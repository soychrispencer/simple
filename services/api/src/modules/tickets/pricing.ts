import { DEFAULT_TICKET_EVENT_SETTINGS } from '@simple/types';
import type { TicketEventSettings, TicketPricePhase } from '@simple/types';

/** Órdenes con dinero recibido y al menos una entrada vigente. */
export const PAID_ORDER_STATUSES = ['paid', 'partially_refunded'];

export function isPaidOrderStatus(status: string): boolean {
    return PAID_ORDER_STATUSES.includes(status);
}

export function resolveEventSettings(raw: Partial<TicketEventSettings> | null | undefined): TicketEventSettings {
    return { ...DEFAULT_TICKET_EVENT_SETTINGS, ...(raw ?? {}) };
}

export type PriceableTicketType = {
    kind: string;
    priceAmount: number;
    pricePhases?: TicketPricePhase[] | null;
    soldCount: number;
    reservedCount: number;
};

/**
 * Precio vigente de un tipo de entrada. Las etapas se evalúan en orden: rige la primera
 * que no haya vencido por fecha ni agotado su cupo; si no queda ninguna, el precio final.
 */
export function resolveTicketTypePrice(
    type: PriceableTicketType,
    now = new Date(),
): { price: number; phase: { name: string; endsAt: string | null; remaining: number | null } | null } {
    if (type.kind === 'free' || type.kind === 'courtesy') return { price: 0, phase: null };
    const committed = type.soldCount + type.reservedCount;
    for (const phase of type.pricePhases ?? []) {
        if (phase.endsAt && new Date(phase.endsAt) <= now) continue;
        if (phase.maxSold != null && committed >= phase.maxSold) continue;
        return {
            price: phase.price,
            phase: {
                name: phase.name,
                endsAt: phase.endsAt,
                remaining: phase.maxSold != null ? phase.maxSold - committed : null,
            },
        };
    }
    return { price: type.priceAmount, phase: null };
}

export type OrderTotals = {
    subtotalAmount: number;
    discountAmount: number;
    giftCardAmount: number;
    totalAmount: number;
};

/** El descuento rebaja solo entradas; la tarjeta de regalo paga lo que quede, incluidos adicionales y aporte. */
export function computeOrderTotals(input: {
    ticketsAmount: number;
    addonsAmount: number;
    donationAmount: number;
    discountAmount: number;
    giftCardBalance: number;
}): OrderTotals {
    const discountAmount = Math.min(Math.max(0, input.discountAmount), input.ticketsAmount);
    const subtotalAmount = input.ticketsAmount + input.addonsAmount + input.donationAmount;
    const payable = subtotalAmount - discountAmount;
    const giftCardAmount = Math.min(Math.max(0, input.giftCardBalance), payable);
    return { subtotalAmount, discountAmount, giftCardAmount, totalAmount: payable - giftCardAmount };
}

export type RefundableOrder = {
    subtotalAmount: number;
    discountAmount: number;
    addonsAmount: number;
    donationAmount: number;
    totalAmount: number;
    giftCardAmount: number;
};

/** Valor pagado por cada entrada, con el descuento repartido en proporción a su precio. */
export function computeTicketPaidValue(order: RefundableOrder, ticketPrice: number): number {
    const ticketsAmount = order.subtotalAmount - order.addonsAmount - order.donationAmount;
    if (ticketsAmount <= 0) return 0;
    return (ticketPrice * (ticketsAmount - order.discountAmount)) / ticketsAmount;
}

/** Reparte un valor a devolver entre dinero y saldo de tarjeta de regalo, según cómo se pagó. */
export function splitRefundAmount(order: RefundableOrder, value: number): { money: number; giftCard: number } {
    const paid = order.totalAmount + order.giftCardAmount;
    if (paid <= 0) return { money: 0, giftCard: 0 };
    const rounded = Math.min(Math.round(value), paid);
    const money = Math.min(order.totalAmount, Math.round((rounded * order.totalAmount) / paid));
    return { money, giftCard: Math.min(order.giftCardAmount, rounded - money) };
}

export { findOrphanSeat } from '@simple/types';

import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketAddons, ticketCoupons, ticketEvents, ticketGiftCards, ticketOrders, ticketTypes } from '../../db/schema/tickets.js';
import { isInviteLocked } from './event-config.js';
import { computeOrderTotals, isPaidOrderStatus, resolveEventSettings, resolveTicketTypePrice, type OrderTotals } from './pricing.js';
import { resolveAndApplyCouponTx } from './promotions.js';
import { TicketDomainError } from './utils.js';
import type { CreateTicketCheckoutInput, TicketCheckoutQuote } from '@simple/types';

type EventRow = typeof ticketEvents.$inferSelect;

export type CheckoutPricing = OrderTotals & {
    couponId: string | null;
    discountLabel: string | null;
    giftCardId: string | null;
    referredByOrderId: string | null;
};

/**
 * Aplica cupón o descuento de amigo, aporte y tarjeta de regalo.
 * Con `lock` descuenta el saldo y el uso del cupón dentro de la transacción de compra.
 */
export async function priceCheckout(tx: any, input: {
    event: EventRow;
    lines: Array<{ ticketTypeId: string; subtotal: number }>;
    addonsAmount: number;
    payload: Pick<CreateTicketCheckoutInput, 'couponCode' | 'referralCode' | 'giftCardCode' | 'donationAmount' | 'buyerEmail'>;
    lock: boolean;
    onError?: (field: 'coupon' | 'giftCard' | 'referral', message: string) => void;
}): Promise<CheckoutPricing> {
    const { event, payload } = input;
    const settings = resolveEventSettings(event.settings);
    const attempt = async <T>(field: 'coupon' | 'giftCard' | 'referral', run: () => Promise<T>): Promise<T | null> => {
        try {
            return await run();
        } catch (error) {
            if (!input.onError || !(error instanceof TicketDomainError)) throw error;
            input.onError(field, error.message);
            return null;
        }
    };
    const ticketsAmount = input.lines.reduce((sum, l) => sum + l.subtotal, 0);
    const donationAmount = settings.donationsEnabled ? Math.max(0, payload.donationAmount ?? 0) : 0;
    let discountAmount = 0;
    let discountLabel: string | null = null;
    let couponId: string | null = null;
    let referredByOrderId: string | null = null;

    if (payload.couponCode?.trim()) {
        const applied = await attempt('coupon', () => resolveAndApplyCouponTx(tx, {
            accountId: event.accountId, eventId: event.id, couponCode: payload.couponCode!, items: input.lines, lockForUpdate: input.lock,
        }));
        if (applied) {
            discountAmount = applied.discountAmount;
            discountLabel = applied.coupon.code;
            couponId = applied.coupon.id;
            if (input.lock) {
                await tx.update(ticketCoupons).set({ usedCount: sql`${ticketCoupons.usedCount} + 1`, updatedAt: new Date() }).where(eq(ticketCoupons.id, couponId));
            }
        }
    }

    if (payload.referralCode?.trim() && settings.referralEnabled) {
        const friend = await attempt('referral', () => resolveReferrer(tx, event.id, payload.referralCode!, payload.buyerEmail));
        if (friend) {
            referredByOrderId = friend;
            // No se suma al cupón: gana el descuento mayor.
            const friendDiscount = Math.round((ticketsAmount * settings.referralFriendPercent) / 100);
            if (!couponId && friendDiscount > 0) {
                discountAmount = friendDiscount;
                discountLabel = `Invitación de amigo (${settings.referralFriendPercent}%)`;
            }
        }
    }

    let card: typeof ticketGiftCards.$inferSelect | null = null;
    if (payload.giftCardCode?.trim()) {
        card = await attempt('giftCard', () => resolveGiftCard(tx, event.accountId, payload.giftCardCode!, input.lock));
    }
    const totals = computeOrderTotals({
        ticketsAmount, addonsAmount: input.addonsAmount, donationAmount, discountAmount, giftCardBalance: card?.balance ?? 0,
    });
    if (input.lock && card && totals.giftCardAmount > 0) {
        await tx.update(ticketGiftCards).set({ balance: sql`${ticketGiftCards.balance} - ${totals.giftCardAmount}` }).where(eq(ticketGiftCards.id, card.id));
    }
    return { ...totals, couponId, discountLabel, giftCardId: card && totals.giftCardAmount > 0 ? card.id : null, referredByOrderId };
}

async function resolveReferrer(tx: any, eventId: string, code: string, buyerEmail: string): Promise<string> {
    const [order]: Array<typeof ticketOrders.$inferSelect> = await tx.select().from(ticketOrders)
        .where(and(eq(ticketOrders.referralCode, code.trim().toUpperCase()), eq(ticketOrders.eventId, eventId))).limit(1);
    if (!order || !isPaidOrderStatus(order.status)) throw new TicketDomainError('El código de invitación no es válido.', 'INVALID_REFERRAL', 400);
    if (order.buyerEmail.toLowerCase() === buyerEmail.trim().toLowerCase()) {
        throw new TicketDomainError('No puedes usar tu propio código de invitación.', 'SELF_REFERRAL', 400);
    }
    return order.id;
}

async function resolveGiftCard(tx: any, accountId: string, code: string, lock: boolean): Promise<typeof ticketGiftCards.$inferSelect> {
    const query = tx.select().from(ticketGiftCards)
        .where(and(eq(ticketGiftCards.accountId, accountId), sql`lower(${ticketGiftCards.code}) = ${code.trim().toLowerCase()}`));
    const [card] = lock ? await query.for('update') : await query;
    if (!card || !card.isActive) throw new TicketDomainError('La tarjeta de regalo no es válida.', 'INVALID_GIFT_CARD', 400);
    if (card.expiresAt && card.expiresAt <= new Date()) throw new TicketDomainError('La tarjeta de regalo venció.', 'GIFT_CARD_EXPIRED', 400);
    if (card.balance <= 0) throw new TicketDomainError('La tarjeta de regalo no tiene saldo.', 'GIFT_CARD_EMPTY', 400);
    return card;
}

/** Calcula el total sin reservar nada, para mostrarlo mientras se arma la compra. */
export async function quoteTicketCheckout(slug: string, payload: {
    items: Array<{ ticketTypeId: string; quantity: number; customPrice?: number }>;
    addons?: Array<{ addonId: string; quantity: number }>;
} & Pick<CreateTicketCheckoutInput, 'couponCode' | 'referralCode' | 'giftCardCode' | 'donationAmount' | 'inviteCode'> & { buyerEmail?: string }): Promise<TicketCheckoutQuote> {
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.slug, slug.trim().toLowerCase()));
    if (!event || event.status === 'draft' || isInviteLocked(event, payload.inviteCode)) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }
    const [types, addons] = await Promise.all([
        payload.items.length ? db.select().from(ticketTypes).where(and(eq(ticketTypes.eventId, event.id), inArray(ticketTypes.id, payload.items.map((i) => i.ticketTypeId)))) : [],
        payload.addons?.length ? db.select().from(ticketAddons).where(and(eq(ticketAddons.eventId, event.id), inArray(ticketAddons.id, payload.addons.map((a) => a.addonId)))) : [],
    ]);
    const lines = payload.items.flatMap((item) => {
        const type = types.find((t) => t.id === item.ticketTypeId);
        if (!type) return [];
        const base = resolveTicketTypePrice(type).price;
        const unit = type.flexiblePrice && item.customPrice != null ? Math.max(base, item.customPrice) : base;
        return [{ ticketTypeId: type.id, subtotal: unit * item.quantity }];
    });
    const addonsAmount = (payload.addons ?? []).reduce((sum, a) => sum + (addons.find((row) => row.id === a.addonId)?.priceAmount ?? 0) * a.quantity, 0);
    const errors = { coupon: null as string | null, giftCard: null as string | null, referral: null as string | null };
    const priced = await priceCheckout(db, {
        event, lines, addonsAmount, payload: { ...payload, buyerEmail: payload.buyerEmail ?? '' }, lock: false,
        onError: (field, message) => { errors[field] = message; },
    });
    const ticketsAmount = lines.reduce((sum, l) => sum + l.subtotal, 0);
    return {
        ok: true,
        ticketsAmount,
        addonsAmount,
        donationAmount: priced.subtotalAmount - ticketsAmount - addonsAmount,
        discountAmount: priced.discountAmount,
        discountLabel: priced.discountLabel,
        giftCardAmount: priced.giftCardAmount,
        total: priced.totalAmount,
        couponError: errors.coupon,
        giftCardError: errors.giftCard,
        referralError: errors.referral,
    };
}

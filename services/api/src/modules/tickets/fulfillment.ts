import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import {
    ticketAccessRequests,
    ticketCoupons,
    ticketEvents,
    ticketGiftCards,
    ticketInventoryReservations,
    ticketOrderItems,
    ticketOrders,
    ticketResaleListings,
    ticketSeats,
    ticketTypes,
    ticketWaitlistEntries,
} from '../../db/schema/tickets.js';
import { confirmOrderAddonsTx, releaseOrderAddonsTx } from './addons.js';
import { enqueueTicketDeliveryTx } from './deliveries.js';
import { confirmOrderReservationsTx, releaseOrderReservationsTx, TicketInventoryError } from './inventory.js';
import { issueTicketsForOrderTx, type IssuedTicketSummary } from './issuance.js';
import { isPaidOrderStatus, PAID_ORDER_STATUSES, resolveEventSettings } from './pricing.js';
import { completeResalePurchaseTx } from './resale.js';
import { confirmOrderSeatsTx, releaseOrderSeatsTx } from './seatmaps-and-waitlist.js';
import { generateReferralCode, TicketDomainError } from './utils.js';

type OrderRow = typeof ticketOrders.$inferSelect;

/** Datos de la compra que se guardan junto a la orden. */
export type OrderExtraData = {
    answers?: Record<string, string | boolean>;
    attendees?: Array<{ ticketTypeId: string; firstName: string; lastName: string; email?: string | null; answers?: Record<string, string | boolean> }>;
    seatIds?: string[];
    note?: string | null;
};

const CLOSED_UNPAID = ['expired', 'failed', 'cancelled'];

/**
 * Devuelve todo lo que una orden sin pagar tenía tomado: cupos, butacas, adicionales,
 * uso del cupón, saldo de tarjeta de regalo, reventa y pase de acceso.
 * Debe llamarse con la orden bloqueada y antes de cambiarle el estado.
 * Una orden en revisión ya no retiene nada: se liberó al pasar a ese estado.
 */
export async function releaseOrderHoldsTx(tx: any, order: OrderRow, target: 'released' | 'expired' = 'released'): Promise<number> {
    if (isPaidOrderStatus(order.status) || CLOSED_UNPAID.includes(order.status) || ['refunded', 'payment_review'].includes(order.status)) return 0;
    const released = await releaseOrderReservationsTx(tx, order.id, target);
    await releaseOrderSeatsTx(tx, order.id);
    await releaseOrderAddonsTx(tx, order.id);
    if (order.couponId) {
        await tx.update(ticketCoupons).set({ usedCount: sql`GREATEST(0, ${ticketCoupons.usedCount} - 1)` }).where(eq(ticketCoupons.id, order.couponId));
    }
    if (order.giftCardId && order.giftCardAmount > 0) {
        await tx.update(ticketGiftCards).set({ balance: sql`${ticketGiftCards.balance} + ${order.giftCardAmount}` }).where(eq(ticketGiftCards.id, order.giftCardId));
    }
    await tx.update(ticketResaleListings).set({ status: 'active', buyerOrderId: null, reservedUntil: null })
        .where(and(eq(ticketResaleListings.buyerOrderId, order.id), eq(ticketResaleListings.status, 'reserved')));
    await tx.update(ticketAccessRequests).set({ status: 'approved', orderId: null })
        .where(and(eq(ticketAccessRequests.orderId, order.id), eq(ticketAccessRequests.status, 'used')));
    return released;
}

/** Vuelve a tomar los cupos de una orden vencida cuyo pago llegó tarde. Falla si ya no quedan. */
async function retakeInventoryTx(tx: any, order: OrderRow): Promise<void> {
    const items: Array<typeof ticketOrderItems.$inferSelect> = await tx.select().from(ticketOrderItems)
        .where(eq(ticketOrderItems.orderId, order.id)).orderBy(asc(ticketOrderItems.ticketTypeId));
    for (const item of items) {
        const taken = await tx.update(ticketTypes)
            .set({ soldCount: sql`${ticketTypes.soldCount} + ${item.quantity}`, updatedAt: new Date() })
            .where(and(eq(ticketTypes.id, item.ticketTypeId), sql`${ticketTypes.soldCount} + ${ticketTypes.reservedCount} + ${item.quantity} <= ${ticketTypes.quota}`))
            .returning({ id: ticketTypes.id });
        if (taken.length === 0) throw new TicketInventoryError(`"${item.ticketTypeNameSnapshot}" se agotó antes de confirmar el pago.`, 'LATE_PAYMENT_NO_STOCK', 409);
    }
    const seatIds = (order.buyerExtraData as OrderExtraData | null)?.seatIds ?? [];
    if (seatIds.length > 0) {
        const seats = await tx.update(ticketSeats).set({ status: 'reserved', orderId: order.id, reservedUntil: null })
            .where(and(inArray(ticketSeats.id, seatIds), eq(ticketSeats.status, 'available'))).returning({ id: ticketSeats.id });
        if (seats.length !== seatIds.length) throw new TicketInventoryError('Las butacas se vendieron antes de confirmar el pago.', 'LATE_PAYMENT_NO_SEATS', 409);
    }
    if (order.couponId) {
        await tx.update(ticketCoupons).set({ usedCount: sql`${ticketCoupons.usedCount} + 1` }).where(eq(ticketCoupons.id, order.couponId));
    }
    if (order.giftCardId && order.giftCardAmount > 0) {
        const card = await tx.update(ticketGiftCards).set({ balance: sql`${ticketGiftCards.balance} - ${order.giftCardAmount}` })
            .where(and(eq(ticketGiftCards.id, order.giftCardId), sql`${ticketGiftCards.balance} >= ${order.giftCardAmount}`))
            .returning({ id: ticketGiftCards.id });
        if (card.length === 0) throw new TicketInventoryError('La tarjeta de regalo ya no tiene saldo suficiente.', 'LATE_PAYMENT_NO_BALANCE', 409);
    }
}

export type FulfillmentResult =
    | { ok: true; alreadyPaid: boolean; issued: IssuedTicketSummary[]; deliveryIds: string[]; resaleListingId: string | null }
    | { ok: false; reason: string };

/**
 * Único camino para dejar una orden pagada: confirma lo reservado, emite las entradas y
 * encola los correos. Si el pago llegó tarde y ya no hay cupo, la orden queda en revisión.
 */
export async function fulfillPaidOrderTx(tx: any, orderId: string, options?: { sendEmail?: boolean }): Promise<FulfillmentResult> {
    const [order]: OrderRow[] = await tx.select().from(ticketOrders).where(eq(ticketOrders.id, orderId)).limit(1).for('update');
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    if (isPaidOrderStatus(order.status)) {
        return { ok: true, alreadyPaid: true, issued: await issueTicketsForOrderTx(tx, order.id), deliveryIds: [], resaleListingId: null };
    }
    if (order.status === 'refunded') return { ok: false, reason: 'La orden ya fue reembolsada.' };

    const now = new Date();
    let resaleListingId: string | null = null;
    try {
        await tx.transaction(async (sp: any) => {
            if (order.channel === 'resale') {
                resaleListingId = await completeResalePurchaseTx(sp, order);
                return;
            }
            const reservations: Array<{ status: string }> = await sp.select({ status: ticketInventoryReservations.status })
                .from(ticketInventoryReservations).where(eq(ticketInventoryReservations.orderId, order.id));
            const neverReserved = reservations.length === 0 && !CLOSED_UNPAID.includes(order.status) && order.status !== 'payment_review';
            if (neverReserved || reservations.some((r) => r.status === 'active')) {
                await confirmOrderReservationsTx(sp, order.id, order.eventId);
            } else {
                await retakeInventoryTx(sp, order);
            }
            await confirmOrderSeatsTx(sp, order.id);
            await confirmOrderAddonsTx(sp, order.id);
        });
    } catch (error) {
        if (!(error instanceof TicketInventoryError) && !(error instanceof TicketDomainError)) throw error;
        await releaseOrderHoldsTx(tx, order);
        await tx.update(ticketOrders).set({ status: 'payment_review', updatedAt: now }).where(eq(ticketOrders.id, order.id));
        return { ok: false, reason: error.message };
    }

    await tx.update(ticketOrders).set({
        status: 'paid',
        paidAt: now,
        updatedAt: now,
        referralCode: order.referralCode ?? generateReferralCode(),
    }).where(eq(ticketOrders.id, order.id));
    await tx.update(ticketWaitlistEntries).set({ status: 'converted' }).where(and(
        eq(ticketWaitlistEntries.eventId, order.eventId),
        sql`lower(${ticketWaitlistEntries.email}) = ${order.buyerEmail.toLowerCase()}`,
        inArray(ticketWaitlistEntries.status, ['waiting', 'notified']),
    ));

    const issued = await issueTicketsForOrderTx(tx, order.id);
    const deliveryIds: string[] = [];
    if (options?.sendEmail !== false) {
        const main = await enqueueTicketDeliveryTx(tx, {
            accountId: order.accountId, orderId: order.id, recipientEmail: order.buyerEmail, kind: 'confirmation_tickets',
        });
        deliveryIds.push(main.id);
        // Cada asistente con correo propio recibe solo su entrada.
        const byEmail = new Map<string, string[]>();
        for (const t of issued) {
            const email = t.attendeeEmail?.toLowerCase();
            if (email && email !== order.buyerEmail.toLowerCase()) byEmail.set(email, [...(byEmail.get(email) ?? []), t.publicCode]);
        }
        for (const [email, codes] of byEmail) {
            const extra = await enqueueTicketDeliveryTx(tx, {
                accountId: order.accountId, orderId: order.id, recipientEmail: email, kind: 'attendee_ticket', payload: { ticketCodes: codes },
            });
            deliveryIds.push(extra.id);
        }
    }
    if (order.referredByOrderId) {
        const rewardId = await rewardReferrerTx(tx, order.referredByOrderId);
        if (rewardId) deliveryIds.push(rewardId);
    }
    return { ok: true, alreadyPaid: false, issued, deliveryIds, resaleListingId };
}

/** Avisa a quien invitó cuando completa la meta de amigos. */
async function rewardReferrerTx(tx: any, referrerOrderId: string): Promise<string | null> {
    const [row] = await tx.select({ order: ticketOrders, settings: ticketEvents.settings, title: ticketEvents.title }).from(ticketOrders)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketOrders.eventId)).where(eq(ticketOrders.id, referrerOrderId)).for('update', { of: ticketOrders });
    if (!row) return null;
    const settings = resolveEventSettings(row.settings);
    const [friends] = await tx.select({ count: sql<number>`COUNT(*)::int` }).from(ticketOrders)
        .where(and(eq(ticketOrders.referredByOrderId, referrerOrderId), inArray(ticketOrders.status, PAID_ORDER_STATUSES)));
    if (!settings.referralReward || friends?.count !== settings.referralGoal) return null;
    const delivery = await enqueueTicketDeliveryTx(tx, {
        accountId: row.order.accountId, orderId: row.order.id, recipientEmail: row.order.buyerEmail, kind: 'notice',
        payload: {
            subject: `Ganaste tu premio por invitar a ${row.title}`,
            headline: '¡Lo lograste!',
            body: `${settings.referralGoal} amigos compraron con tu enlace para ${row.title}.\n\nTu premio: ${settings.referralReward}. Muestra este correo al organizador para recibirlo.`,
        },
    });
    return delivery.id;
}

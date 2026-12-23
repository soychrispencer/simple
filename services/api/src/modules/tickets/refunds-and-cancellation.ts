import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketGiftCards,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    ticketRefunds,
    ticketResaleListings,
    tickets,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { refundOrderAddonsTx } from './addons.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { getOrganizerEventDetail, TicketDomainError } from './events.js';
import { releaseOrderHoldsTx } from './fulfillment.js';
import { insertGiftCardTx } from './gift-cards.js';
import { restockTicketsTx } from './inventory.js';
import { formatPersonName } from './issuance.js';
import { mercadoPagoTicketsGateway, type TicketPaymentGatewayAdapter } from './payment-gateway.js';
import { computeTicketPaidValue, isPaidOrderStatus, splitRefundAmount } from './pricing.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import { logTicketAudit } from './utils.js';
import type { TicketEventCancelResponse, TicketEventCancelSummary } from '@simple/types';

type OrderRow = typeof ticketOrders.$inferSelect;

/**
 * Devuelve una orden completa o solo algunas entradas. Primero se marca la devolución en curso,
 * luego se pide a la pasarela y al final se anulan las entradas y se reponen los cupos:
 * si la pasarela falla, nada queda anulado y se puede reintentar sin cobrar dos veces.
 */
export async function refundTicketOrder(input: {
    order: OrderRow;
    /** Vacío o ausente = todo lo que quede vigente. */
    ticketIds?: string[];
    reason: string;
    actorUserId: string | null;
    deliveryKind?: 'refund' | 'event_cancelled';
    restock?: boolean;
    /** Entrega el dinero como saldo en una tarjeta de regalo, sin pasar por la pasarela. */
    asCredit?: boolean;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<{ ok: true; amount: number; giftCardAmount: number; manual: boolean; providerRefundId: string | null }> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const reason = input.reason.trim();

    const plan = await db.transaction(async (tx) => {
        const [order]: OrderRow[] = await tx.select().from(ticketOrders).where(eq(ticketOrders.id, input.order.id)).for('update');
        if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
        const lateReview = order.status === 'payment_review';
        if (lateReview && input.asCredit) throw new TicketDomainError('Un pago en revisión se devuelve al medio de pago original.', 'REVIEW_REFUND_AS_CREDIT', 409);
        if (!isPaidOrderStatus(order.status) && !lateReview && order.status !== 'refund_pending') {
            throw new TicketDomainError('Solo se pueden devolver órdenes pagadas.', 'ORDER_NOT_REFUNDABLE', 409);
        }
        const [payment] = await tx.select().from(ticketPayments)
            .where(and(eq(ticketPayments.orderId, order.id), eq(ticketPayments.status, 'approved'))).limit(1);
        if (!payment) throw new TicketDomainError('No hay un pago aprobado para esta orden.', 'PAYMENT_NOT_FOUND', 404);

        const all = await tx.select({ ticket: tickets, unitPrice: ticketOrderItems.unitPrice, admits: ticketTypes.admitsPerUnit })
            .from(tickets)
            .innerJoin(ticketOrderItems, eq(ticketOrderItems.id, tickets.orderItemId))
            .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
            .where(eq(tickets.orderId, order.id)).for('update', { of: tickets });
        const wanted = input.ticketIds?.length ? new Set(input.ticketIds) : null;
        const active = all.filter((t) => t.ticket.status === 'valid');
        const selected = wanted ? active.filter((t) => wanted.has(t.ticket.id)) : active;
        if (wanted && selected.length !== wanted.size) {
            throw new TicketDomainError('Alguna entrada ya fue usada, transferida o devuelta.', 'TICKETS_NOT_REFUNDABLE', 409);
        }
        const used = all.filter((t) => t.ticket.status === 'used').length;
        if (!wanted && used > 0) {
            throw new TicketDomainError('Hay entradas ya usadas. Elige cuáles de las restantes devolver.', 'TICKETS_ALREADY_USED', 409);
        }
        if (selected.length === 0 && all.length > 0) throw new TicketDomainError('No quedan entradas por devolver.', 'NOTHING_TO_REFUND', 409);
        const selectedIds = selected.map((t) => t.ticket.id);
        const [reselling] = selectedIds.length === 0 ? [] : await tx.select({ id: ticketResaleListings.id }).from(ticketResaleListings)
            .where(and(inArray(ticketResaleListings.ticketId, selectedIds), eq(ticketResaleListings.status, 'reserved')));
        if (reselling) throw new TicketDomainError('Alguien está comprando una de estas entradas en la reventa. Intenta en unos minutos.', 'RESALE_IN_PROGRESS', 409);

        // Si no queda nada vigente ni usado se devuelve todo el saldo, incluidos adicionales y aporte.
        const closes = selected.length === active.length && used === 0;
        const paidValue = order.totalAmount + order.giftCardAmount;
        const [done] = await tx.select({
            money: sql<number>`COALESCE(SUM(${ticketRefunds.amount}), 0)::int`,
        }).from(ticketRefunds).where(and(eq(ticketRefunds.orderId, order.id), eq(ticketRefunds.status, 'approved')));
        const moneyLeft = Math.max(0, order.totalAmount - (done?.money ?? 0));
        const giftLeft = Math.max(0, order.giftCardAmount - (paidValue > 0 && order.totalAmount > 0
            ? Math.round(((done?.money ?? 0) * order.giftCardAmount) / order.totalAmount) : 0));
        const value = selected.reduce((sum, t) => sum + computeTicketPaidValue(order, t.unitPrice) / Math.max(1, t.admits), 0);
        // En revisión no hay entradas ni saldo retenido: se devuelve lo que realmente se recibió.
        const split = lateReview ? { money: payment.amount, giftCard: 0 } : closes ? { money: moneyLeft, giftCard: giftLeft } : splitRefundAmount(order, value);
        const money = lateReview ? split.money : Math.min(split.money, moneyLeft);
        const giftCard = Math.min(split.giftCard, giftLeft);

        // La clave depende de las entradas: reintentar la misma devolución no duplica el reembolso.
        const key = `st-refund:${order.id}:${closes ? 'all' : [...selectedIds].sort().map((id) => id.slice(0, 8)).join('')}`.slice(0, 250);
        const [refund] = await tx.insert(ticketRefunds).values({
            accountId: order.accountId, orderId: order.id, paymentId: payment.id, requestedByUserId: input.actorUserId,
            amount: money, currency: payment.currency, reason, status: 'processing', attempts: 1,
            ticketIds: selectedIds, idempotencyKey: key, requestedAt: new Date(),
        }).onConflictDoUpdate({
            target: ticketRefunds.idempotencyKey,
            set: { status: 'processing', attempts: sql`${ticketRefunds.attempts} + 1`, lastError: null, amount: money, ticketIds: selectedIds },
            setWhere: sql`${ticketRefunds.status} <> 'approved' AND (${ticketRefunds.status} <> 'processing' OR ${ticketRefunds.requestedAt} < now() - interval '2 minutes')`,
        }).returning();
        if (!refund) throw new TicketDomainError('Esta devolución ya se está procesando.', 'REFUND_IN_PROGRESS', 409);
        const [event] = await tx.select({ organizerId: ticketEvents.organizerId }).from(ticketEvents).where(eq(ticketEvents.id, order.eventId));
        return { order, payment, refund, lateReview, selectedIds, closes, money, giftCard, organizerId: event!.organizerId };
    });

    const asCredit = Boolean(input.asCredit) && plan.money > 0;
    const viaGateway = !asCredit && plan.payment.provider === 'mercadopago' && Boolean(plan.payment.providerPaymentId) && plan.money > 0;
    let providerRefundId: string | null = null;
    if (viaGateway) {
        try {
            const res = await gateway.refundPaymentTotal({
                paymentId: plan.payment.providerPaymentId!,
                organizerId: plan.organizerId,
                idempotencyKey: plan.refund.idempotencyKey,
                ...(!plan.lateReview && plan.money < plan.order.totalAmount ? { amount: plan.money } : {}),
            });
            providerRefundId = res?.id != null ? String(res.id) : null;
        } catch (error) {
            await db.update(ticketRefunds).set({
                status: 'review_required',
                lastError: error instanceof Error ? error.message.slice(0, 500) : 'Error de la pasarela de pago',
            }).where(eq(ticketRefunds.id, plan.refund.id));
            throw error;
        }
    }

    const deliveryId = await db.transaction(async (tx) => {
        const now = new Date();
        const rows = plan.selectedIds.length === 0 ? [] : await tx.update(tickets)
            .set({ status: 'refunded', voidedAt: now, voidReason: reason })
            .where(and(inArray(tickets.id, plan.selectedIds), eq(tickets.status, 'valid'))).returning();
        if (plan.selectedIds.length > 0) {
            await tx.update(ticketResaleListings).set({ status: 'cancelled' })
                .where(and(inArray(ticketResaleListings.ticketId, plan.selectedIds), eq(ticketResaleListings.status, 'active')));
        }
        if (input.restock !== false) await restockTicketsTx(tx, plan.order.eventId, rows);
        if (plan.closes) await refundOrderAddonsTx(tx, plan.order.id);
        if (plan.giftCard > 0 && plan.order.giftCardId) {
            await tx.update(ticketGiftCards).set({ balance: sql`LEAST(${ticketGiftCards.initialAmount}, ${ticketGiftCards.balance} + ${plan.giftCard})` })
                .where(eq(ticketGiftCards.id, plan.order.giftCardId));
        }
        await tx.update(ticketOrders).set({
            status: plan.closes ? 'refunded' : 'partially_refunded',
            // El aviso de la pasarela puede llegar antes y registrar el total.
            refundedAmount: sql`LEAST(${ticketOrders.totalAmount}, ${ticketOrders.refundedAmount} + ${plan.money})`,
            refundedAt: now,
            updatedAt: now,
        }).where(eq(ticketOrders.id, plan.order.id));
        if (plan.closes) await tx.update(ticketPayments).set({ status: 'refunded', updatedAt: now }).where(eq(ticketPayments.id, plan.payment.id));
        await tx.update(ticketRefunds).set({ status: 'approved', providerRefundId, completedAt: now }).where(eq(ticketRefunds.id, plan.refund.id));
        const credit = asCredit ? await insertGiftCardTx(tx, {
            accountId: plan.order.accountId, amount: plan.money, source: 'refund', recipientEmail: plan.order.buyerEmail,
            recipientName: formatPersonName(plan.order.buyerFirstName, plan.order.buyerLastName), note: `Devolución de la orden ${plan.order.publicId}`,
        }) : null;
        const delivery = await enqueueTicketDeliveryTx(tx, {
            accountId: plan.order.accountId, orderId: plan.order.id, recipientEmail: plan.order.buyerEmail,
            kind: input.deliveryKind ?? 'refund',
            payload: {
                reason, amount: plan.money, giftCardAmount: plan.giftCard, partial: !plan.closes, ticketCount: rows.length,
                manual: !viaGateway && !asCredit && plan.money > 0, ...(credit ? { creditCode: credit.code } : {}),
            },
        });
        return delivery.id as string;
    });

    await logTicketAudit({
        accountId: plan.order.accountId, eventId: plan.order.eventId, actorUserId: input.actorUserId,
        entityType: 'order', entityId: plan.order.id, action: plan.closes ? 'refund' : 'partial_refund',
        metadata: { publicId: plan.order.publicId, amount: plan.money, giftCard: plan.giftCard, tickets: plan.selectedIds.length, providerRefundId, reason },
    });
    void deliverSingleTicketEmail(deliveryId);
    void dispatchTicketWebhookEvent({
        accountId: plan.order.accountId, eventName: 'order.refunded',
        data: { eventId: plan.order.eventId, orderPublicId: plan.order.publicId, amount: plan.money, partial: !plan.closes },
    });
    return { ok: true, amount: plan.money, giftCardAmount: plan.giftCard, manual: !viaGateway && !asCredit && plan.money > 0, providerRefundId };
}

export async function refundPaidTicketOrder(input: {
    accountId: string;
    actorUserId: string;
    publicId: string;
    reason: string;
    ticketIds?: string[];
    asCredit?: boolean;
    gateway?: TicketPaymentGatewayAdapter;
}) {
    const order = await db.query.ticketOrders.findFirst({
        where: and(eq(ticketOrders.publicId, input.publicId.trim()), eq(ticketOrders.accountId, input.accountId)),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    return refundTicketOrder({ ...input, order });
}

/** Reembolso parcial a quien vendió en la reventa oficial. Devuelve false si debe hacerse a mano. */
export async function refundResaleSeller(
    listing: typeof ticketResaleListings.$inferSelect,
    gateway: TicketPaymentGatewayAdapter = mercadoPagoTicketsGateway,
): Promise<boolean> {
    const [payment] = await db.select().from(ticketPayments)
        .where(and(eq(ticketPayments.orderId, listing.sellerOrderId), eq(ticketPayments.status, 'approved'))).limit(1);
    const [event] = await db.select({ organizerId: ticketEvents.organizerId }).from(ticketEvents).where(eq(ticketEvents.id, listing.eventId));
    if (!payment || !event || payment.provider !== 'mercadopago' || !payment.providerPaymentId) return false;
    const key = `st-resale:${listing.id}`;
    let providerRefundId: string | null = null;
    try {
        const res = await gateway.refundPaymentTotal({ paymentId: payment.providerPaymentId, organizerId: event.organizerId, idempotencyKey: key, amount: listing.priceAmount });
        providerRefundId = res?.id != null ? String(res.id) : null;
    } catch {
        return false;
    }
    await db.transaction(async (tx) => {
        const now = new Date();
        const inserted = await tx.insert(ticketRefunds).values({
            accountId: listing.accountId, orderId: listing.sellerOrderId, paymentId: payment.id, amount: listing.priceAmount,
            currency: payment.currency, reason: 'Vendida en la reventa oficial', status: 'approved', attempts: 1,
            ticketIds: [listing.ticketId], providerRefundId, idempotencyKey: key, requestedAt: now, completedAt: now,
        }).onConflictDoNothing().returning({ id: ticketRefunds.id });
        if (inserted.length === 0) return;
        const [left] = await tx.select({ count: sql<number>`COUNT(*)::int` }).from(tickets)
            .where(and(eq(tickets.orderId, listing.sellerOrderId), inArray(tickets.status, ['valid', 'used'])));
        await tx.update(ticketOrders).set({
            status: (left?.count ?? 0) > 0 ? 'partially_refunded' : 'refunded',
            refundedAmount: sql`${ticketOrders.refundedAmount} + ${listing.priceAmount}`,
            refundedAt: now, updatedAt: now,
        }).where(eq(ticketOrders.id, listing.sellerOrderId));
    });
    return true;
}

export async function cancelTicketEventWithRefunds(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    reason: string;
    refundPaidOrders: boolean;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<TicketEventCancelResponse> {
    const reason = input.reason.trim();
    if (reason.length < 3) throw new TicketDomainError('Debes indicar un motivo claro de cancelación.', 'INVALID_CANCEL_REASON', 400);
    const voidReason = `Evento cancelado: ${reason}`;

    const prep = await db.transaction(async (tx) => {
        const [eventRow] = await tx.select().from(ticketEvents)
            .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId))).limit(1).for('update');
        if (!eventRow) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        if (eventRow.status === 'cancelled') throw new TicketDomainError('Este evento ya se encuentra cancelado.', 'EVENT_ALREADY_CANCELLED', 409);
        const now = new Date();
        await tx.update(ticketEvents).set({ status: 'cancelled', cancelledAt: now, cancellationReason: reason, updatedAt: now })
            .where(eq(ticketEvents.id, eventRow.id));
        const orders = await tx.select().from(ticketOrders).where(eq(ticketOrders.eventId, eventRow.id)).for('update');
        let pendingOrdersCancelled = 0;
        let freeOrdersVoided = 0;
        const deliveryIds: string[] = [];
        const paid: OrderRow[] = [];
        for (const order of orders) {
            if (['pending', 'awaiting_payment', 'payment_pending'].includes(order.status)) {
                await releaseOrderHoldsTx(tx, order);
                await tx.update(ticketOrders).set({ status: 'cancelled', cancelledAt: now, updatedAt: now }).where(eq(ticketOrders.id, order.id));
                pendingOrdersCancelled += 1;
            } else if (isPaidOrderStatus(order.status) && order.totalAmount === 0 && order.giftCardAmount === 0) {
                await tx.update(ticketOrders).set({ status: 'cancelled', cancelledAt: now, updatedAt: now }).where(eq(ticketOrders.id, order.id));
                await tx.update(tickets).set({ status: 'voided', voidedAt: now, voidReason })
                    .where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
                const delivery = await enqueueTicketDeliveryTx(tx, {
                    accountId: order.accountId, orderId: order.id, recipientEmail: order.buyerEmail, kind: 'event_cancelled', payload: { reason },
                });
                deliveryIds.push(delivery.id);
                freeOrdersVoided += 1;
            } else if (isPaidOrderStatus(order.status) || order.status === 'payment_review') {
                // En revisión también hay dinero recibido que devolver.
                paid.push(order);
            }
        }
        await tx.update(ticketResaleListings).set({ status: 'cancelled' })
            .where(and(eq(ticketResaleListings.eventId, eventRow.id), eq(ticketResaleListings.status, 'active')));
        return { eventRow, pendingOrdersCancelled, freeOrdersVoided, deliveryIds, paid };
    });
    for (const id of prep.deliveryIds) void deliverSingleTicketEmail(id);

    const summary: TicketEventCancelSummary = {
        refundsApproved: 0,
        freeOrdersVoided: prep.freeOrdersVoided,
        pendingOrdersCancelled: prep.pendingOrdersCancelled,
        refundsReview: 0,
        skipped: [],
    };
    for (const order of prep.paid) {
        if (!input.refundPaidOrders) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Devolución masiva omitida por el organizador' });
            const delivery = await enqueueTicketDeliveryTx(db, {
                accountId: order.accountId, orderId: order.id, recipientEmail: order.buyerEmail, kind: 'event_cancelled', payload: { reason, pendingRefund: true },
            });
            void deliverSingleTicketEmail(delivery.id);
            continue;
        }
        try {
            const result = await refundTicketOrder({
                order, reason: voidReason, actorUserId: input.actorUserId, deliveryKind: 'event_cancelled', restock: false, gateway: input.gateway,
            });
            summary.refundsApproved += 1;
            if (result.manual) {
                summary.skipped.push({ orderPublicId: order.publicId, reason: 'Se pagó fuera de Mercado Pago: transfiere tú la devolución' });
            }
        } catch (error) {
            if (error instanceof TicketDomainError && error.code === 'TICKETS_ALREADY_USED') {
                summary.skipped.push({ orderPublicId: order.publicId, reason: 'Tiene entradas ya usadas en el acceso' });
                continue;
            }
            // En revisión se conserva el estado: ahí se devuelve lo recibido, no el total de la orden.
            if (order.status !== 'payment_review') {
                await db.update(ticketOrders).set({ status: 'refund_pending', updatedAt: new Date() }).where(eq(ticketOrders.id, order.id));
            }
            summary.refundsReview += 1;
        }
    }

    await logTicketAudit({
        accountId: input.accountId, eventId: prep.eventRow.id, actorUserId: input.actorUserId,
        entityType: 'event', entityId: prep.eventRow.id, action: 'cancel',
        metadata: { reason, refundPaidOrders: input.refundPaidOrders, summary },
    });
    void dispatchTicketWebhookEvent({ accountId: input.accountId, eventName: 'event.cancelled', data: { eventId: prep.eventRow.id, reason } });
    const event = await getOrganizerEventDetail(input.accountId, prep.eventRow.id);
    if (!event) throw new TicketDomainError('Evento no encontrado tras cancelar.', 'EVENT_NOT_FOUND', 404);
    return { ok: true, event, summary };
}

import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    ticketRefunds,
    tickets,
    ticketTokens,
} from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { getOrganizerEventDetail, TicketDomainError } from './events.js';
import { releaseOrderReservationsTx } from './inventory.js';
import { releaseOrderSeatsTx } from './seatmaps-and-waitlist.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import type { TicketEventCancelResponse, TicketEventCancelSummary } from '@simple/types';
import { generateOpaqueToken, logTicketAudit } from './utils.js';
import {
    mercadoPagoTicketsGateway,
    sanitizeMpRawPayload,
    type TicketPaymentGatewayAdapter,
} from './payment-gateway.js';
export async function refundPaidTicketOrder(input: {
    accountId: string;
    actorUserId: string;
    publicId: string;
    reason: string;
    gateway?: TicketPaymentGatewayAdapter;
}) {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const order = await db.query.ticketOrders.findFirst({
        where: and(
            eq(ticketOrders.publicId, input.publicId.trim()),
            eq(ticketOrders.accountId, input.accountId),
        ),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    if (order.status !== 'paid') {
        throw new TicketDomainError('Solo se pueden reembolsar Ã³rdenes pagadas.', 'ORDER_NOT_REFUNDABLE', 409);
    }

    const [payment] = await db.select()
        .from(ticketPayments)
        .where(and(eq(ticketPayments.orderId, order.id), eq(ticketPayments.status, 'approved')))
        .limit(1);
    if (!payment) {
        throw new TicketDomainError('No se encontrÃ³ un pago aprobado asociado a la orden.', 'PAYMENT_NOT_FOUND', 404);
    }

    // Impedir reembolso automÃ¡tico si ya hay entradas utilizadas en puerta
    const usedTickets = await db.select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'used')))
        .limit(1);
    if (usedTickets.length > 0) {
        throw new TicketDomainError(
            'Esta orden tiene entradas ya utilizadas en el acceso; no es elegible para devoluciÃ³n automÃ¡tica.',
            'TICKETS_ALREADY_USED',
            409,
        );
    }

    const event = await db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) });
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    let providerRefundId: string | null = null;
    if (payment.provider === 'mercadopago' && payment.providerPaymentId && order.totalAmount > 0) {
        const res = await gateway.refundPaymentTotal({
            paymentId: payment.providerPaymentId,
            organizerId: event.organizerId,
            idempotencyKey: `st-refund:${order.id}`,
        });
        providerRefundId = res?.id != null ? String(res.id) : null;
    }

    const deliveryId = await db.transaction(async (tx) => {
        const now = new Date();
        await tx.update(ticketOrders).set({
            status: 'refunded',
            refundedAt: now,
            updatedAt: now,
        }).where(eq(ticketOrders.id, order.id));

        await tx.update(ticketPayments).set({
            status: 'refunded',
            updatedAt: now,
        }).where(eq(ticketPayments.id, payment.id));

        await tx.update(tickets).set({
            status: 'refunded',
            voidedAt: now,
            voidReason: input.reason.trim(),
        }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));

        await releaseOrderSeatsTx(tx, order.id);

        await tx.insert(ticketRefunds).values({
            accountId: order.accountId,
            orderId: order.id,
            paymentId: payment.id,
            requestedByUserId: input.actorUserId,
            amount: order.totalAmount,
            currency: order.currency,
            reason: input.reason.trim(),
            status: 'approved',
            providerRefundId,
            attempts: 1,
            idempotencyKey: `st-refund:${order.id}`,
            requestedAt: now,
            completedAt: now,
        }).onConflictDoUpdate({
            target: ticketRefunds.idempotencyKey,
            set: {
                status: 'approved',
                providerRefundId,
                attempts: sql`${ticketRefunds.attempts} + 1`,
                lastError: null,
                completedAt: now,
            },
        });

        const delivery = await enqueueTicketDeliveryTx(tx, {
            accountId: order.accountId,
            orderId: order.id,
            recipientEmail: order.buyerEmail,
            kind: 'refund',
            payload: { reason: input.reason.trim() },
        });

        return delivery.id;
    });

    await logTicketAudit({
        accountId: input.accountId,
        eventId: order.eventId,
        actorUserId: input.actorUserId,
        entityType: 'order',
        entityId: order.id,
        action: 'refund',
        metadata: { publicId: order.publicId, amount: order.totalAmount, providerRefundId, reason: input.reason },
    });

    void deliverSingleTicketEmail(deliveryId);
    return { ok: true, providerRefundId };
}

export async function cancelTicketEventWithRefunds(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    reason: string;
    refundPaidOrders: boolean;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<TicketEventCancelResponse> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
        throw new TicketDomainError('Debes indicar un motivo claro de cancelaciÃ³n.', 'INVALID_CANCEL_REASON', 400);
    }

    const prep = await db.transaction(async (tx) => {
        const [eventRow] = await tx.select()
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)))
            .limit(1)
            .for('update');

        if (!eventRow) {
            throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        }
        if (eventRow.status === 'cancelled') {
            throw new TicketDomainError('Este evento ya se encuentra cancelado.', 'EVENT_ALREADY_CANCELLED', 409);
        }

        const now = new Date();
        await tx.update(ticketEvents).set({
            status: 'cancelled',
            cancelledAt: now,
            cancellationReason: trimmedReason,
            updatedAt: now,
        }).where(eq(ticketEvents.id, eventRow.id));

        const eventOrders = await tx.select()
            .from(ticketOrders)
            .where(eq(ticketOrders.eventId, eventRow.id));

        let pendingOrdersCancelled = 0;
        let freeOrdersVoided = 0;
        const deliveryIds: string[] = [];
        const paidOrdersToProcess: Array<typeof ticketOrders.$inferSelect> = [];

        for (const order of eventOrders) {
            if (order.status === 'pending' || order.status === 'awaiting_payment' || order.status === 'payment_pending') {
                await releaseOrderReservationsTx(tx, order.id, 'released');
                await tx.update(ticketOrders).set({
                    status: 'cancelled',
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                pendingOrdersCancelled += 1;
            } else if (order.status === 'paid') {
                if (order.totalAmount === 0) {
                    await tx.update(ticketOrders).set({
                        status: 'cancelled',
                        updatedAt: now,
                    }).where(eq(ticketOrders.id, order.id));
                    await tx.update(tickets).set({
                        status: 'void',
                        voidedAt: now,
                        voidReason: `Evento cancelado: ${trimmedReason}`,
                    }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
                    const delivery = await enqueueTicketDeliveryTx(tx, {
                        accountId: order.accountId,
                        orderId: order.id,
                        recipientEmail: order.buyerEmail,
                        kind: 'event_cancelled',
                        payload: { reason: trimmedReason },
                    });
                    deliveryIds.push(delivery.id);
                    freeOrdersVoided += 1;
                } else {
                    paidOrdersToProcess.push(order);
                }
            }
        }

        return {
            eventRow,
            pendingOrdersCancelled,
            freeOrdersVoided,
            deliveryIds,
            paidOrdersToProcess,
        };
    });

    for (const deliveryId of prep.deliveryIds) {
        void deliverSingleTicketEmail(deliveryId);
    }

    const summary: TicketEventCancelSummary = {
        refundsApproved: 0,
        freeOrdersVoided: prep.freeOrdersVoided,
        pendingOrdersCancelled: prep.pendingOrdersCancelled,
        refundsReview: 0,
        skipped: [],
    };

    for (const order of prep.paidOrdersToProcess) {
        if (!input.refundPaidOrders) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Reembolso masivo omitido por el organizador' });
            continue;
        }

        const [usedTicket] = await db.select({ id: tickets.id })
            .from(tickets)
            .where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'used')))
            .limit(1);
        if (usedTicket) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Tiene entradas ya utilizadas en acceso' });
            continue;
        }

        const [payment] = await db.select()
            .from(ticketPayments)
            .where(and(eq(ticketPayments.orderId, order.id), eq(ticketPayments.status, 'approved')))
            .limit(1);

        if (!payment || payment.provider !== 'mercadopago' || !payment.providerPaymentId) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Sin pago electrÃ³nico elegible' });
            continue;
        }

        try {
            const refundRes = await gateway.refundPaymentTotal({
                paymentId: payment.providerPaymentId,
                organizerId: prep.eventRow.organizerId,
                idempotencyKey: `st-cancel-refund:${order.id}`,
            });
            const providerRefundId = refundRes?.id != null ? String(refundRes.id) : null;

            const cancelDeliveryId = await db.transaction(async (tx) => {
                const now = new Date();
                await tx.update(ticketOrders).set({
                    status: 'refunded',
                    refundedAt: now,
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                await tx.update(ticketPayments).set({
                    status: 'refunded',
                    updatedAt: now,
                }).where(eq(ticketPayments.id, payment.id));
                await tx.update(tickets).set({
                    status: 'refunded',
                    voidedAt: now,
                    voidReason: `Evento cancelado: ${trimmedReason}`,
                }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
                await tx.insert(ticketRefunds).values({
                    accountId: order.accountId,
                    orderId: order.id,
                    paymentId: payment.id,
                    requestedByUserId: input.actorUserId,
                    amount: order.totalAmount,
                    currency: order.currency,
                    reason: `Evento cancelado: ${trimmedReason}`,
                    status: 'approved',
                    providerRefundId,
                    attempts: 1,
                    idempotencyKey: `st-cancel-refund:${order.id}`,
                    requestedAt: now,
                    completedAt: now,
                }).onConflictDoUpdate({
                    target: ticketRefunds.idempotencyKey,
                    set: {
                        status: 'approved',
                        providerRefundId,
                        completedAt: now,
                    },
                });
                const delivery = await enqueueTicketDeliveryTx(tx, {
                    accountId: order.accountId,
                    orderId: order.id,
                    recipientEmail: order.buyerEmail,
                    kind: 'event_cancelled',
                    payload: { reason: trimmedReason },
                });
                return delivery.id;
            });

            void deliverSingleTicketEmail(cancelDeliveryId);
            summary.refundsApproved += 1;
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Error al procesar reembolso en Mercado Pago';
            await db.transaction(async (tx) => {
                const now = new Date();
                await tx.update(ticketOrders).set({
                    status: 'refund_pending',
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                await tx.insert(ticketRefunds).values({
                    accountId: order.accountId,
                    orderId: order.id,
                    paymentId: payment.id,
                    requestedByUserId: input.actorUserId,
                    amount: order.totalAmount,
                    currency: order.currency,
                    reason: `Evento cancelado: ${trimmedReason}`,
                    status: 'review_required',
                    attempts: 1,
                    lastError: errorMessage,
                    idempotencyKey: `st-cancel-refund:${order.id}`,
                    requestedAt: now,
                }).onConflictDoUpdate({
                    target: ticketRefunds.idempotencyKey,
                    set: {
                        status: 'review_required',
                        attempts: sql`${ticketRefunds.attempts} + 1`,
                        lastError: errorMessage,
                    },
                });
            });
            summary.refundsReview += 1;
        }
    }

    await logTicketAudit({
        accountId: input.accountId,
        eventId: prep.eventRow.id,
        actorUserId: input.actorUserId,
        entityType: 'event',
        entityId: prep.eventRow.id,
        action: 'cancel',
        metadata: {
            reason: trimmedReason,
            refundPaidOrders: input.refundPaidOrders,
            summary,
        },
    });

    const eventView = await getOrganizerEventDetail(input.accountId, prep.eventRow.id);
    if (!eventView) {
        throw new TicketDomainError('Evento no encontrado tras cancelar.', 'EVENT_NOT_FOUND', 404);
    }

    return {
        ok: true,
        event: eventView,
        summary,
    };
}

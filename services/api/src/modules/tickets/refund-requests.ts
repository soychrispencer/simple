import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketOrderItems, ticketOrders, ticketRefundRequests, tickets, ticketTransfers, ticketTypes } from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { formatPersonName } from './issuance.js';
import { canRequestRefund } from './order-view.js';
import { computeTicketPaidValue, resolveEventSettings } from './pricing.js';
import { refundTicketOrder } from './refunds-and-cancellation.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import { logTicketAudit, TicketDomainError } from './utils.js';
import type { TicketRefundRequestView } from '@simple/types';

type OrderRow = typeof ticketOrders.$inferSelect;

export async function createRefundRequest(input: { order: OrderRow; ticketCodes?: string[]; reason: string }): Promise<{ ok: true }> {
    const { order } = input;
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, order.eventId));
    if (!event || !(await canRequestRefund(order, event, resolveEventSettings(event.settings)))) {
        throw new TicketDomainError('El plazo para pedir una devolución ya terminó.', 'REFUND_WINDOW_CLOSED', 409);
    }
    const [all, transfers] = await Promise.all([
        db.select().from(tickets).where(eq(tickets.orderId, order.id)),
        db.select({ ticketId: ticketTransfers.ticketId, toEmail: ticketTransfers.toEmail }).from(ticketTransfers)
            .innerJoin(tickets, eq(tickets.id, ticketTransfers.ticketId))
            .where(eq(tickets.orderId, order.id)).orderBy(asc(ticketTransfers.transferredAt)),
    ]);
    // Una entrada regalada ya es de otra persona: quien compró no puede anulársela.
    const holder = new Map(transfers.map((t) => [t.ticketId, t.toEmail.toLowerCase()]));
    const buyer = order.buyerEmail.toLowerCase();
    const valid = all.filter((t) => t.status === 'valid' && (holder.get(t.id) ?? buyer) === buyer);
    const codes = input.ticketCodes?.length ? new Set(input.ticketCodes) : null;
    const chosen = codes ? valid.filter((t) => codes.has(t.publicCode)) : valid;
    if (chosen.length === 0 || (codes && chosen.length !== codes.size)) {
        throw new TicketDomainError('Elige entradas vigentes de esta compra.', 'TICKETS_NOT_REFUNDABLE', 409);
    }
    const inserted = await db.insert(ticketRefundRequests).values({
        accountId: order.accountId, eventId: order.eventId, orderId: order.id, reason: input.reason.trim(),
        ticketIds: chosen.length === all.length ? [] : chosen.map((t) => t.id),
    }).onConflictDoNothing().returning({ id: ticketRefundRequests.id });
    if (inserted.length === 0) throw new TicketDomainError('Ya tienes una solicitud en revisión.', 'REFUND_REQUEST_OPEN', 409);
    void dispatchTicketWebhookEvent({ accountId: order.accountId, eventName: 'refund.requested', data: { eventId: order.eventId, orderPublicId: order.publicId } });
    return { ok: true };
}

export async function listRefundRequests(accountId: string, eventId?: string | null): Promise<TicketRefundRequestView[]> {
    const rows = await db.select({ request: ticketRefundRequests, order: ticketOrders, title: ticketEvents.title }).from(ticketRefundRequests)
        .innerJoin(ticketOrders, eq(ticketOrders.id, ticketRefundRequests.orderId))
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketRefundRequests.eventId))
        .where(and(eq(ticketRefundRequests.accountId, accountId), ...(eventId ? [eq(ticketRefundRequests.eventId, eventId)] : [])))
        .orderBy(desc(ticketRefundRequests.createdAt)).limit(300);
    const ticketRows = rows.length === 0 ? [] : await db.select({ ticket: tickets, unitPrice: ticketOrderItems.unitPrice, admits: ticketTypes.admitsPerUnit }).from(tickets)
        .innerJoin(ticketOrderItems, eq(ticketOrderItems.id, tickets.orderItemId))
        .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
        .where(inArray(tickets.orderId, rows.map((r) => r.order.id)));
    return rows.map(({ request, order, title }) => {
        const mine = ticketRows.filter((t) => t.ticket.orderId === order.id);
        const partial = (request.ticketIds ?? []).length > 0;
        const chosen = partial ? mine.filter((t) => request.ticketIds.includes(t.ticket.id)) : mine;
        const amount = partial
            ? Math.round(chosen.reduce((sum, t) => sum + computeTicketPaidValue(order, t.unitPrice) / Math.max(1, t.admits), 0))
            : order.totalAmount + order.giftCardAmount;
        return {
            id: request.id, orderPublicId: order.publicId, eventTitle: title, buyerName: formatPersonName(order.buyerFirstName, order.buyerLastName),
            buyerEmail: order.buyerEmail, reason: request.reason, ticketCount: chosen.length, amount,
            status: request.status as TicketRefundRequestView['status'], responseNote: request.responseNote, createdAt: request.createdAt.toISOString(),
        };
    });
}

export async function resolveRefundRequest(input: {
    accountId: string;
    actorUserId: string;
    requestId: string;
    approve: boolean;
    note?: string | null;
    asCredit?: boolean;
}): Promise<{ ok: true; amount: number; manual: boolean }> {
    // Reclamar la solicitud evita que dos personas la resuelvan a la vez.
    const [request] = await db.update(ticketRefundRequests).set({ status: input.approve ? 'processing' : 'rejected', responseNote: input.note?.trim() || null, resolvedByUserId: input.actorUserId, resolvedAt: new Date() })
        .where(and(eq(ticketRefundRequests.id, input.requestId), eq(ticketRefundRequests.accountId, input.accountId), eq(ticketRefundRequests.status, 'pending'))).returning();
    if (!request) throw new TicketDomainError('La solicitud ya fue resuelta.', 'REFUND_REQUEST_CLOSED', 409);
    const [order] = await db.select().from(ticketOrders).where(eq(ticketOrders.id, request.orderId));
    if (!input.approve) {
        const delivery = await enqueueTicketDeliveryTx(db, {
            accountId: order!.accountId, orderId: order!.id, recipientEmail: order!.buyerEmail, kind: 'notice',
            payload: {
                subject: 'respuesta a tu solicitud de devolución',
                headline: 'Tu solicitud de devolución no fue aprobada',
                body: `El organizador revisó tu solicitud para la orden ${order!.publicId} y no la aprobó. Tus entradas siguen vigentes.${request.responseNote ? `\n\nRespuesta: ${request.responseNote}` : ''}`,
            },
        });
        void deliverSingleTicketEmail(delivery.id);
        return { ok: true, amount: 0, manual: false };
    }
    try {
        const refund = await refundTicketOrder({
            order: order!, ticketIds: request.ticketIds ?? [], reason: `Solicitud del comprador: ${request.reason}`, actorUserId: input.actorUserId, asCredit: input.asCredit,
        });
        await db.update(ticketRefundRequests).set({ status: 'approved' }).where(eq(ticketRefundRequests.id, request.id));
        await logTicketAudit({ accountId: input.accountId, eventId: request.eventId, actorUserId: input.actorUserId, entityType: 'refund_request', entityId: request.id, action: 'approve', metadata: { amount: refund.amount } });
        return { ok: true, amount: refund.amount + refund.giftCardAmount, manual: refund.manual };
    } catch (error) {
        await db.update(ticketRefundRequests).set({ status: 'pending', resolvedAt: null, resolvedByUserId: null }).where(eq(ticketRefundRequests.id, request.id));
        throw error;
    }
}

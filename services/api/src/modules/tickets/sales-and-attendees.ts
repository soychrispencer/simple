import { and, desc, eq, gte, ilike, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketDeliveries,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    ticketRefunds,
    tickets,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { TicketDomainError } from './events.js';
import { logTicketAudit } from './utils.js';
import type {
    TicketAttendeeStatus,
    TicketAttendeeView,
    TicketSaleOrderDetail,
    TicketSaleOrderView,
    TicketSalesQuery,
    TicketSalesResponse,
} from '@simple/types';

export async function listOrganizerSales(accountId: string, query: TicketSalesQuery): Promise<TicketSalesResponse> {
    const limit = Math.min(Math.max(query.limit ?? 30, 1), 100);
    const conditions = [eq(ticketOrders.accountId, accountId)];

    if (query.eventId) {
        conditions.push(eq(ticketOrders.eventId, query.eventId));
    }
    if (query.status && query.status !== 'all') {
        if (query.status === 'paid') conditions.push(eq(ticketOrders.status, 'paid'));
        else if (query.status === 'pending') conditions.push(inArray(ticketOrders.status, ['pending', 'awaiting_payment', 'payment_pending']));
        else if (query.status === 'review') conditions.push(inArray(ticketOrders.status, ['payment_review', 'refund_pending']));
        else if (query.status === 'refunded') conditions.push(inArray(ticketOrders.status, ['refunded', 'partially_refunded']));
        else if (query.status === 'failed') conditions.push(inArray(ticketOrders.status, ['failed', 'expired', 'cancelled']));
    }
    if (query.period && query.period !== 'all') {
        const days = query.period === '7d' ? 7 : query.period === '30d' ? 30 : 90;
        conditions.push(gte(ticketOrders.createdAt, new Date(Date.now() - days * 86_400_000)));
    }
    if (query.q?.trim()) {
        const pattern = `%${query.q.trim()}%`;
        conditions.push(or(
            ilike(ticketOrders.publicId, pattern),
            ilike(ticketOrders.buyerFirstName, pattern),
            ilike(ticketOrders.buyerLastName, pattern),
            ilike(ticketOrders.buyerEmail, pattern),
        )!);
    }
    if (query.cursor) {
        const cursorDate = new Date(query.cursor);
        if (!Number.isNaN(cursorDate.getTime())) {
            conditions.push(lt(ticketOrders.createdAt, cursorDate));
        }
    }

    const rows = await db.select()
        .from(ticketOrders)
        .where(and(...conditions))
        .orderBy(desc(ticketOrders.createdAt))
        .limit(limit + 1);

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? pageRows[pageRows.length - 1]!.createdAt.toISOString() : null;

    const orderIds = pageRows.map((r) => r.id);
    const eventIds = [...new Set(pageRows.map((r) => r.eventId))];

    const [events, items, payments] = await Promise.all([
        eventIds.length ? db.select({ id: ticketEvents.id, title: ticketEvents.title }).from(ticketEvents).where(inArray(ticketEvents.id, eventIds)) : [],
        orderIds.length ? db.select({ orderId: ticketOrderItems.orderId, qty: ticketOrderItems.quantity }).from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, orderIds)) : [],
        orderIds.length ? db.select().from(ticketPayments).where(inArray(ticketPayments.orderId, orderIds)) : [],
    ]);

    const eventMap = new Map(events.map((e) => [e.id, e.title]));
    const qtyByOrder = new Map<string, number>();
    for (const item of items) {
        qtyByOrder.set(item.orderId, (qtyByOrder.get(item.orderId) ?? 0) + item.qty);
    }
    const paymentByOrder = new Map(payments.map((p) => [p.orderId, p]));

    const orders: TicketSaleOrderView[] = pageRows.map((order) => {
        const pay = paymentByOrder.get(order.id);
        return {
            publicId: order.publicId,
            createdAt: order.createdAt.toISOString(),
            paidAt: order.paidAt ? order.paidAt.toISOString() : null,
            buyerName: `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
            buyerEmail: order.buyerEmail,
            status: order.status as TicketSaleOrderView['status'],
            ticketCount: qtyByOrder.get(order.id) ?? 0,
            total: order.totalAmount,
            currency: order.currency,
            paymentMethod: (order.paymentMethod || 'mercadopago') as TicketSaleOrderView['paymentMethod'],
            transferReference: order.transferReference ?? null,
            providerFee: pay?.providerFeeAmount ?? null,
            netAmount: pay?.netReceivedAmount ?? (order.totalAmount === 0 ? 0 : null),
            providerPaymentId: pay?.providerPaymentId ?? null,
            event: { title: eventMap.get(order.eventId) ?? 'Evento' },
        };
    });

    // Resumen financiero consolidado del espacio (o evento filtrado)
    const summaryConditions = [eq(ticketOrders.accountId, accountId)];
    if (query.eventId) summaryConditions.push(eq(ticketOrders.eventId, query.eventId));

    const allSummaryOrders = await db.select({
        id: ticketOrders.id,
        status: ticketOrders.status,
        totalAmount: ticketOrders.totalAmount,
    }).from(ticketOrders).where(and(...summaryConditions));

    const paidIds = allSummaryOrders.filter((o) => o.status === 'paid').map((o) => o.id);
    const [paidPayments, paidItems] = await Promise.all([
        paidIds.length ? db.select().from(ticketPayments).where(inArray(ticketPayments.orderId, paidIds)) : [],
        paidIds.length ? db.select({ qty: ticketOrderItems.quantity }).from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, paidIds)) : [],
    ]);

    const paidGross = allSummaryOrders.filter((o) => o.status === 'paid').reduce((s, o) => s + o.totalAmount, 0);
    const refundedTotal = allSummaryOrders.filter((o) => o.status === 'refunded').reduce((s, o) => s + o.totalAmount, 0);
    const providerFees = paidPayments.reduce((s, p) => s + (p.providerFeeAmount ?? 0), 0);
    const unknownProviderFeeOrders = paidPayments.filter((p) => p.amount > 0 && p.providerFeeAmount == null).length;
    const netCollected = paidPayments.reduce((s, p) => s + (p.netReceivedAmount ?? (p.amount - (p.providerFeeAmount ?? 0))), 0);
    const paidTickets = paidItems.reduce((s, i) => s + i.qty, 0);
    const reviewOrders = allSummaryOrders.filter((o) => o.status === 'payment_review' || o.status === 'refund_pending').length;

    return {
        ok: true,
        orders,
        nextCursor,
        summary: {
            paidGross,
            providerFees,
            netCollected,
            refundedTotal,
            paidOrders: paidIds.length,
            paidTickets,
            reviewOrders,
            unknownProviderFeeOrders,
        },
    };
}

export async function getOrganizerSaleDetail(accountId: string, publicId: string): Promise<TicketSaleOrderDetail | null> {
    const order = await db.query.ticketOrders.findFirst({
        where: and(eq(ticketOrders.publicId, publicId.trim()), eq(ticketOrders.accountId, accountId)),
    });
    if (!order) return null;

    const [event, items, payment, refunds, deliveries, usedCountRow] = await Promise.all([
        db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) }),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.orderId, order.id)),
        db.query.ticketPayments.findFirst({ where: eq(ticketPayments.orderId, order.id) }),
        db.select().from(ticketRefunds).where(eq(ticketRefunds.orderId, order.id)),
        db.select().from(ticketDeliveries).where(eq(ticketDeliveries.orderId, order.id)).orderBy(desc(ticketDeliveries.createdAt)),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(tickets).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'used'))),
    ]);

    const usedCount = usedCountRow[0]?.count ?? 0;
    const refundAllowed = order.status === 'paid' && usedCount === 0;

    return {
        publicId: order.publicId,
        createdAt: order.createdAt.toISOString(),
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        buyerName: `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
        buyerEmail: order.buyerEmail,
        buyerPhone: order.buyerPhone,
        status: order.status as TicketSaleOrderDetail['status'],
        ticketCount: items.reduce((s, i) => s + i.quantity, 0),
        total: order.totalAmount,
        platformFee: order.platformFeeAmount,
        currency: order.currency,
        paymentMethod: (order.paymentMethod || 'mercadopago') as TicketSaleOrderDetail['paymentMethod'],
        transferReference: order.transferReference ?? null,
        providerFee: payment?.providerFeeAmount ?? null,
        netAmount: payment?.netReceivedAmount ?? null,
        providerPaymentId: payment?.providerPaymentId ?? null,
        refundedAt: order.refundedAt ? order.refundedAt.toISOString() : null,
        event: { title: event?.title ?? 'Evento' },
        items: items.map((i) => ({
            id: i.id,
            name: i.ticketTypeNameSnapshot,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            subtotal: i.subtotalAmount,
        })),
        refunds: refunds.map((r) => ({
            id: r.id,
            amount: r.amount,
            currency: r.currency,
            reason: r.reason,
            status: r.status as TicketSaleOrderDetail['refunds'][number]['status'],
            requestedAt: r.requestedAt.toISOString(),
            attempts: r.attempts,
            providerRefundId: r.providerRefundId,
            error: r.lastError,
        })),
        refundEligibility: refundAllowed
            ? { allowed: true }
            : {
                allowed: false,
                reason: usedCount > 0
                    ? 'Hay entradas ya ingresadas en el recinto.'
                    : 'Solo las órdenes pagadas pueden reembolsarse.',
            },
        deliveries: deliveries.map((d) => ({
            id: d.id,
            recipient: d.recipientEmail,
            createdAt: d.createdAt.toISOString(),
            error: d.errorMessage,
            reason: d.kind,
            status: d.status === 'sent' ? 'sent' : d.status === 'skipped' ? 'skipped' : 'failed',
        })),
    };
}

export async function listEventAttendees(
    accountId: string,
    eventId: string,
    options?: { q?: string; status?: TicketAttendeeStatus; limit?: number },
): Promise<{ attendees: TicketAttendeeView[] }> {
    const conditions = [eq(tickets.eventId, eventId), eq(tickets.accountId, accountId)];
    if (options?.status && options.status !== 'all') {
        if (options.status === 'pending') conditions.push(eq(tickets.status, 'valid'));
        else if (options.status === 'admitted') conditions.push(eq(tickets.status, 'used'));
        else if (options.status === 'void') conditions.push(inArray(tickets.status, ['voided', 'refunded']));
    }
    if (options?.q?.trim()) {
        const pattern = `%${options.q.trim()}%`;
        conditions.push(or(
            ilike(tickets.publicCode, pattern),
            ilike(ticketAttendees.firstName, pattern),
            ilike(ticketAttendees.lastName, pattern),
            ilike(ticketAttendees.email, pattern),
        )!);
    }

    const rows = await db.select({
        id: tickets.id,
        code: tickets.publicCode,
        status: tickets.status,
        checkedInAt: tickets.checkedInAt,
        firstName: ticketAttendees.firstName,
        lastName: ticketAttendees.lastName,
        email: ticketAttendees.email,
        ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
    })
        .from(tickets)
        .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
        .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
        .where(and(...conditions))
        .orderBy(desc(tickets.issuedAt))
        .limit(Math.min(Math.max(options?.limit ?? 200, 1), 1000));

    return {
        attendees: rows.map((row) => ({
            id: row.id,
            code: row.code,
            ticketTypeName: row.ticketTypeName,
            status: row.status === 'used' ? 'admitted' : row.status === 'valid' ? 'pending' : 'void',
            attendeeName: `${row.firstName} ${row.lastName}`.trim(),
            attendeeEmail: row.email,
            checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
        })),
    };
}

export async function resendOrderTicketsByOrganizer(accountId: string, actorUserId: string, publicId: string) {
    const order = await db.query.ticketOrders.findFirst({
        where: and(eq(ticketOrders.publicId, publicId.trim()), eq(ticketOrders.accountId, accountId)),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    if (order.status !== 'paid') throw new TicketDomainError('Solo se pueden reenviar órdenes pagadas.', 'ORDER_NOT_PAID', 409);

    const delivery = await db.transaction((tx) =>
        enqueueTicketDeliveryTx(tx, {
            accountId: order.accountId,
            orderId: order.id,
            recipientEmail: order.buyerEmail,
            kind: 'resend',
        }),
    );

    await logTicketAudit({
        accountId,
        eventId: order.eventId,
        actorUserId,
        entityType: 'order',
        entityId: order.id,
        action: 'resend_tickets',
        metadata: { publicId: order.publicId },
    });

    return deliverSingleTicketEmail(delivery.id);
}

export async function voidSingleTicket(accountId: string, actorUserId: string, ticketId: string, reason: string) {
    const [ticket] = await db.select()
        .from(tickets)
        .where(and(eq(tickets.id, ticketId), eq(tickets.accountId, accountId)))
        .limit(1);
    if (!ticket) throw new TicketDomainError('Entrada no encontrada.', 'TICKET_NOT_FOUND', 404);
    if (ticket.status !== 'valid') {
        throw new TicketDomainError('Solo se pueden anular entradas válidas no utilizadas.', 'TICKET_NOT_VOIDABLE', 409);
    }

    await db.update(tickets).set({
        status: 'voided',
        voidedAt: new Date(),
        voidReason: reason.trim() || 'Anulada por el organizador',
    }).where(eq(tickets.id, ticket.id));

    await logTicketAudit({
        accountId,
        eventId: ticket.eventId,
        actorUserId,
        entityType: 'ticket',
        entityId: ticket.id,
        action: 'void',
        metadata: { publicCode: ticket.publicCode, reason },
    });

    return { ok: true };
}

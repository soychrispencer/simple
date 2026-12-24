import { likeContains } from '../../lib/like-pattern.js';
import { and, asc, desc, eq, gte, ilike, inArray, lt, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketDeliveries,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    ticketRefunds,
    ticketResaleListings,
    tickets,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { TicketDomainError } from './events.js';
import type { OrderExtraData } from './fulfillment.js';
import { restockTicketsTx } from './inventory.js';
import { formatPersonName } from './issuance.js';
import { listOrderAddonRows } from './order-view.js';
import { computeTicketPaidValue, isPaidOrderStatus, PAID_ORDER_STATUSES, resolveEventSettings } from './pricing.js';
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
        if (query.status === 'paid') conditions.push(inArray(ticketOrders.status, PAID_ORDER_STATUSES));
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
        const pattern = likeContains(query.q.trim());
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
            buyerName: formatPersonName(order.buyerFirstName, order.buyerLastName),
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
            channel: order.channel as TicketSaleOrderView['channel'],
            refundedAmount: order.refundedAmount,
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
        refundedAmount: ticketOrders.refundedAmount,
    }).from(ticketOrders).where(and(...summaryConditions));

    const paidIds = allSummaryOrders.filter((o) => isPaidOrderStatus(o.status)).map((o) => o.id);
    const [paidPayments, paidItems] = await Promise.all([
        paidIds.length ? db.select().from(ticketPayments).where(inArray(ticketPayments.orderId, paidIds)) : [],
        paidIds.length ? db.select({ qty: ticketOrderItems.quantity }).from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, paidIds)) : [],
    ]);

    const paidGross = allSummaryOrders.filter((o) => isPaidOrderStatus(o.status)).reduce((s, o) => s + o.totalAmount - o.refundedAmount, 0);
    const refundedTotal = allSummaryOrders.reduce((s, o) => s + (o.status === 'refunded' ? Math.max(o.refundedAmount, o.totalAmount) : o.refundedAmount), 0);
    const providerFees = paidPayments.reduce((s, p) => s + (p.providerFeeAmount ?? 0), 0);
    const unknownProviderFeeOrders = paidPayments.filter((p) => p.amount > 0 && p.providerFeeAmount == null).length;
    const netCollected = paidPayments.reduce((s, p) => s + (p.netReceivedAmount ?? (p.amount - (p.providerFeeAmount ?? 0))), 0)
        - allSummaryOrders.filter((o) => isPaidOrderStatus(o.status)).reduce((s, o) => s + o.refundedAmount, 0);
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

    const [event, items, payment, refunds, deliveries, ticketRows, addons] = await Promise.all([
        db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) }),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.orderId, order.id)),
        db.query.ticketPayments.findFirst({ where: eq(ticketPayments.orderId, order.id) }),
        db.select().from(ticketRefunds).where(eq(ticketRefunds.orderId, order.id)),
        db.select().from(ticketDeliveries).where(eq(ticketDeliveries.orderId, order.id)).orderBy(desc(ticketDeliveries.createdAt)),
        db.select({ ticket: tickets, attendee: ticketAttendees, item: ticketOrderItems, admits: ticketTypes.admitsPerUnit }).from(tickets)
            .innerJoin(ticketAttendees, eq(ticketAttendees.id, tickets.attendeeId))
            .innerJoin(ticketOrderItems, eq(ticketOrderItems.id, tickets.orderItemId))
            .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
            .where(eq(tickets.orderId, order.id)).orderBy(asc(tickets.createdAt)),
        listOrderAddonRows(order.id),
    ]);

    const questions = new Map(resolveEventSettings(event?.settings).questions.map((q) => [q.id, q.label]));
    const refundableCount = ticketRows.filter((r) => r.ticket.status === 'valid').length;
    const isRetry = order.status === 'refund_pending' || order.status === 'payment_review';
    const refundAllowed = (isPaidOrderStatus(order.status) || isRetry) && Boolean(payment) && (refundableCount > 0 || ticketRows.length === 0);

    return {
        publicId: order.publicId,
        createdAt: order.createdAt.toISOString(),
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        buyerName: formatPersonName(order.buyerFirstName, order.buyerLastName),
        buyerEmail: order.buyerEmail,
        buyerPhone: order.buyerPhone,
        status: order.status as TicketSaleOrderDetail['status'],
        ticketCount: items.reduce((s, i) => s + i.quantity, 0),
        total: order.totalAmount,
        platformFee: order.platformFeeAmount,
        currency: order.currency,
        paymentMethod: (order.paymentMethod || 'mercadopago') as TicketSaleOrderDetail['paymentMethod'],
        transferReference: order.transferReference ?? null,
        receivedAmount: payment?.status === 'approved' ? payment.amount : null,
        providerFee: payment?.providerFeeAmount ?? null,
        netAmount: payment?.netReceivedAmount ?? null,
        providerPaymentId: payment?.providerPaymentId ?? null,
        refundedAt: order.refundedAt ? order.refundedAt.toISOString() : null,
        event: { title: event?.title ?? 'Evento' },
        channel: order.channel as TicketSaleOrderDetail['channel'],
        refundedAmount: order.refundedAmount,
        addons,
        answers: Object.entries((order.buyerExtraData as OrderExtraData | null)?.answers ?? {})
            .map(([id, value]) => ({ label: questions.get(id) ?? 'Pregunta', value: value === true ? 'Sí' : String(value || 'No') })),
        tickets: ticketRows.map((r) => ({
            id: r.ticket.id,
            code: r.ticket.publicCode,
            typeName: r.item.ticketTypeNameSnapshot,
            attendeeName: formatPersonName(r.attendee.firstName, r.attendee.lastName),
            seatLabel: r.ticket.seatLabel,
            status: r.ticket.status,
            refundable: r.ticket.status === 'valid' ? Math.round(computeTicketPaidValue(order, r.item.unitPrice) / Math.max(1, r.admits)) : 0,
        })),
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
            ? { allowed: true, ...(isRetry ? { action: 'retry' } : {}) }
            : {
                allowed: false,
                reason: isPaidOrderStatus(order.status)
                    ? 'No quedan entradas sin usar para devolver.'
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
        else if (options.status === 'void') conditions.push(inArray(tickets.status, ['voided', 'refunded', 'transferred']));
    }
    if (options?.q?.trim()) {
        const pattern = likeContains(options.q.trim());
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
        extraFields: ticketAttendees.extraFields,
        seatLabel: tickets.seatLabel,
        ticketTypeName: ticketOrderItems.ticketTypeNameSnapshot,
    })
        .from(tickets)
        .innerJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
        .innerJoin(ticketOrderItems, eq(tickets.orderItemId, ticketOrderItems.id))
        .where(and(...conditions))
        .orderBy(desc(tickets.issuedAt))
        .limit(Math.min(Math.max(options?.limit ?? 200, 1), 1000));

    const [event] = await db.select({ settings: ticketEvents.settings }).from(ticketEvents).where(eq(ticketEvents.id, eventId));
    const questions = new Map(resolveEventSettings(event?.settings).questions.map((q) => [q.id, q.label]));
    return {
        attendees: rows.map((row) => ({
            id: row.id,
            code: row.code,
            ticketTypeName: row.ticketTypeName,
            status: row.status === 'used' ? 'admitted' : row.status === 'valid' ? 'pending' : 'void',
            attendeeName: formatPersonName(row.firstName, row.lastName),
            attendeeEmail: row.email,
            seatLabel: row.seatLabel,
            answers: Object.entries((row.extraFields ?? {}) as Record<string, unknown>).filter(([id]) => questions.has(id))
                .map(([id, value]) => ({ label: questions.get(id)!, value: value === true ? 'Sí' : String(value || 'No') })),
            checkedInAt: row.checkedInAt ? row.checkedInAt.toISOString() : null,
        })),
    };
}

export async function resendOrderTicketsByOrganizer(accountId: string, actorUserId: string, publicId: string) {
    const order = await db.query.ticketOrders.findFirst({
        where: and(eq(ticketOrders.publicId, publicId.trim()), eq(ticketOrders.accountId, accountId)),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    if (!isPaidOrderStatus(order.status)) throw new TicketDomainError('Solo se pueden reenviar órdenes pagadas.', 'ORDER_NOT_PAID', 409);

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
    const ticket = await db.transaction(async (tx) => {
        const [row] = await tx.select().from(tickets)
            .where(and(eq(tickets.id, ticketId), eq(tickets.accountId, accountId))).for('update');
        if (!row) throw new TicketDomainError('Entrada no encontrada.', 'TICKET_NOT_FOUND', 404);
        if (row.status !== 'valid') {
            throw new TicketDomainError('Solo se pueden anular entradas válidas no utilizadas.', 'TICKET_NOT_VOIDABLE', 409);
        }
        const [selling] = await tx.select({ id: ticketResaleListings.id }).from(ticketResaleListings)
            .where(and(eq(ticketResaleListings.ticketId, row.id), eq(ticketResaleListings.status, 'reserved')));
        if (selling) throw new TicketDomainError('Alguien está comprando esta entrada en la reventa. Intenta en unos minutos.', 'RESALE_IN_PROGRESS', 409);
        await tx.update(ticketResaleListings).set({ status: 'cancelled' })
            .where(and(eq(ticketResaleListings.ticketId, row.id), eq(ticketResaleListings.status, 'active')));
        const voided = await tx.update(tickets).set({
            status: 'voided',
            voidedAt: new Date(),
            voidReason: reason.trim() || 'Anulada por el organizador',
        }).where(eq(tickets.id, row.id)).returning();
        await restockTicketsTx(tx, row.eventId, voided);
        return row;
    });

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

import { buildCsvDocument } from '../../lib/csv.js';
import { likeContains } from '../../lib/like-pattern.js';
import { todayKey } from '@simple/utils';
import { and, asc, desc, eq, gte, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    tickets,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { PAID_ORDER_STATUSES } from './pricing.js';
import { TicketDomainError } from './events.js';
import type { TicketSalesQuery } from '@simple/types';

const CSV_EXPORT_MAX_ROWS = 10_000;

export async function exportOrganizerSalesCsv(
    accountId: string,
    query: Omit<TicketSalesQuery, 'cursor' | 'limit'>,
): Promise<{ filename: string; csv: string }> {
    await assertTicketPlanAllows(accountId, { kind: 'export_csv' });
    const conditions = [eq(ticketOrders.accountId, accountId)];
    if (query.eventId) conditions.push(eq(ticketOrders.eventId, query.eventId));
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

    const orders = await db.select()
        .from(ticketOrders)
        .where(and(...conditions))
        .orderBy(desc(ticketOrders.createdAt))
        .limit(CSV_EXPORT_MAX_ROWS);

    const orderIds = orders.map((o) => o.id);
    const eventIds = [...new Set(orders.map((o) => o.eventId))];

    const [events, items, payments] = await Promise.all([
        eventIds.length ? db.select({ id: ticketEvents.id, title: ticketEvents.title }).from(ticketEvents).where(inArray(ticketEvents.id, eventIds)) : [],
        orderIds.length ? db.select().from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, orderIds)) : [],
        orderIds.length ? db.select().from(ticketPayments).where(inArray(ticketPayments.orderId, orderIds)) : [],
    ]);

    const eventMap = new Map(events.map((e) => [e.id, e.title]));
    const paymentMap = new Map(payments.map((p) => [p.orderId, p]));
    const qtyMap = new Map<string, number>();
    for (const item of items) {
        qtyMap.set(item.orderId, (qtyMap.get(item.orderId) ?? 0) + item.quantity);
    }

    const csv = buildCsvDocument(
        [
            'Orden',
            'Estado',
            'Evento',
            'Comprador',
            'Email',
            'Teléfono',
            'Entradas',
            'Subtotal',
            'Descuento',
            'Comisión SimpleTickets',
            'Total Pagado',
            'Comisión Pasarela',
            'Neto Organizador',
            'ID Pago MP',
            'Fecha Creación',
            'Fecha Pago',
        ],
        orders.map((o) => {
            const p = paymentMap.get(o.id);
            return [
                o.publicId,
                o.status,
                eventMap.get(o.eventId) ?? 'Evento',
                `${o.buyerFirstName} ${o.buyerLastName}`.trim(),
                o.buyerEmail,
                o.buyerPhone ?? '',
                qtyMap.get(o.id) ?? 0,
                o.subtotalAmount,
                o.discountAmount,
                o.platformFeeAmount,
                o.totalAmount,
                p?.providerFeeAmount ?? '',
                p?.netReceivedAmount ?? '',
                p?.providerPaymentId ?? '',
                o.createdAt.toISOString(),
                o.paidAt ? o.paidAt.toISOString() : '',
            ];
        }),
    );

    const stamp = todayKey();
    return {
        filename: `simpletickets-ventas-${stamp}.csv`,
        csv,
    };
}

export async function exportEventAttendeesCsv(
    accountId: string,
    eventId: string,
    query: { q?: string; status?: 'all' | 'pending' | 'admitted' | 'void' },
): Promise<{ filename: string; csv: string }> {
    await assertTicketPlanAllows(accountId, { kind: 'export_csv' });
    const [event] = await db.select()
        .from(ticketEvents)
        .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        .limit(1);
    if (!event) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    const rows = await db.select({
        code: tickets.publicCode,
        status: tickets.status,
        checkedInAt: tickets.checkedInAt,
        ticketTypeName: ticketTypes.name,
        attendeeFirstName: ticketAttendees.firstName,
        attendeeLastName: ticketAttendees.lastName,
        attendeeEmail: ticketAttendees.email,
        orderPublicId: ticketOrders.publicId,
        buyerFirstName: ticketOrders.buyerFirstName,
        buyerLastName: ticketOrders.buyerLastName,
        buyerEmail: ticketOrders.buyerEmail,
    })
        .from(tickets)
        .innerJoin(ticketTypes, eq(tickets.ticketTypeId, ticketTypes.id))
        .innerJoin(ticketOrders, eq(tickets.orderId, ticketOrders.id))
        .leftJoin(ticketAttendees, eq(tickets.attendeeId, ticketAttendees.id))
        .where(eq(tickets.eventId, eventId))
        .orderBy(asc(tickets.createdAt))
        .limit(CSV_EXPORT_MAX_ROWS);

    const search = query.q?.trim().toLowerCase() || '';
    const filtered = rows.filter((row) => {
        const uiStatus = row.status === 'used' ? 'admitted' : row.status === 'valid' ? 'pending' : 'void';
        if (query.status && query.status !== 'all' && uiStatus !== query.status) return false;
        if (!search) return true;
        const fullName = `${row.attendeeFirstName || row.buyerFirstName} ${row.attendeeLastName || row.buyerLastName}`.trim();
        const name = fullName.toLowerCase();
        const email = (row.attendeeEmail || row.buyerEmail || '').toLowerCase();
        return row.code.toLowerCase().includes(search) || name.includes(search) || email.includes(search);
    });

    const csv = buildCsvDocument(
        ['Código Entrada', 'Orden', 'Tipo Entrada', 'Estado', 'Asistente', 'Email', 'Check-in'],
        filtered.map((row) => {
            const uiStatus = row.status === 'used' ? 'Ingresado' : row.status === 'valid' ? 'Pendiente' : 'Anulado';
            const name = `${row.attendeeFirstName || row.buyerFirstName} ${row.attendeeLastName || row.buyerLastName}`.trim();
            const email = row.attendeeEmail || row.buyerEmail;
            return [
                row.code,
                row.orderPublicId,
                row.ticketTypeName,
                uiStatus,
                name,
                email,
                row.checkedInAt ? row.checkedInAt.toISOString() : '',
            ];
        }),
    );

    const safeSlug = event.slug.replace(/[^a-z0-9-_]/gi, '-').slice(0, 60) || 'evento';
    return {
        filename: `asistentes-${safeSlug}.csv`,
        csv,
    };
}

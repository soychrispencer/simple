import { likeContains } from '../../lib/like-pattern.js';
import { todayKey } from '@simple/utils';
import { and, asc, desc, eq, gte, ilike, inArray, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketCoupons,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPayments,
    ticketPromoters,
    tickets,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { assertTicketPlanAllows } from './billing.js';
import { isPaidOrderStatus, PAID_ORDER_STATUSES } from './pricing.js';
import { calculatePromoterCommission, decodePromoterMeta } from './promotions.js';
import { TicketDomainError } from './events.js';
import type { TicketCouponDiscountType, TicketReportsResponse, TicketSalesQuery, TicketTypeKind } from '@simple/types';

const CSV_EXPORT_MAX_ROWS = 10_000;

/**
 * Sanitiza celdas CSV contra formula injection (=, +, -, @, tab, CR)
 * según OWASP CSV Injection guidelines.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
    if (value == null) return '';
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    if (/[",\n\r]/.test(text) || text.startsWith("'")) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

export function buildCsvDocument(
    headers: string[],
    rows: Array<Array<string | number | null | undefined>>,
): string {
    const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
    for (const row of rows) {
        lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
    }
    return `\uFEFF${lines.join('\r\n')}`;
}

export async function getOrganizerTicketReports(
    accountId: string,
    filters: { eventId?: string | null; rangeDays?: number },
): Promise<TicketReportsResponse> {
    const rangeDays = Math.min(Math.max(filters.rangeDays ?? 30, 1), 365);
    const sinceDate = new Date(Date.now() - rangeDays * 86_400_000);
    const scopedEventId = filters.eventId?.trim() || null;

    if (scopedEventId) {
        const [ev] = await db.select({ id: ticketEvents.id })
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, scopedEventId), eq(ticketEvents.accountId, accountId)))
            .limit(1);
        if (!ev) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    const orderConditions = [
        eq(ticketOrders.accountId, accountId),
        gte(ticketOrders.createdAt, sinceDate),
    ];
    if (scopedEventId) {
        orderConditions.push(eq(ticketOrders.eventId, scopedEventId));
    }

    const [orders, events, types] = await Promise.all([
        db.select()
            .from(ticketOrders)
            .where(and(...orderConditions))
            .orderBy(asc(ticketOrders.createdAt)),
        db.select()
            .from(ticketEvents)
            .where(scopedEventId
                ? and(eq(ticketEvents.accountId, accountId), eq(ticketEvents.id, scopedEventId))
                : eq(ticketEvents.accountId, accountId)),
        db.select()
            .from(ticketTypes)
            .where(scopedEventId
                ? and(eq(ticketTypes.accountId, accountId), eq(ticketTypes.eventId, scopedEventId))
                : eq(ticketTypes.accountId, accountId))
            .orderBy(asc(ticketTypes.sortOrder)),
    ]);

    const orderIds = orders.map((o) => o.id);
    const couponIds = [...new Set(orders.map((o) => o.couponId).filter(Boolean) as string[])];
    const promoterIds = [...new Set(orders.map((o) => o.promoterId).filter(Boolean) as string[])];

    const [payments, items, issuedTickets, coupons, promoters] = await Promise.all([
        orderIds.length ? db.select().from(ticketPayments).where(inArray(ticketPayments.orderId, orderIds)) : [],
        orderIds.length ? db.select().from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, orderIds)) : [],
        orderIds.length ? db.select().from(tickets).where(inArray(tickets.orderId, orderIds)) : [],
        couponIds.length ? db.select().from(ticketCoupons).where(inArray(ticketCoupons.id, couponIds)) : [],
        promoterIds.length ? db.select().from(ticketPromoters).where(inArray(ticketPromoters.id, promoterIds)) : [],
    ]);

    const paymentByOrder = new Map(payments.map((p) => [p.orderId, p]));
    const eventMap = new Map(events.map((e) => [e.id, e]));
    const couponMap = new Map(coupons.map((c) => [c.id, c]));
    const promoterMap = new Map(promoters.map((p) => [p.id, p]));

    const paidOrders = orders.filter((o) => isPaidOrderStatus(o.status));

    let grossRevenue = 0;
    let providerFees = 0;
    let netRevenue = 0;
    let discountTotal = 0;

    const paidOrderIds = new Set(paidOrders.map((o) => o.id));
    const dayMap = new Map<string, { date: string; orders: number; tickets: number; grossRevenue: number; netRevenue: number }>();

    const qtyByOrder = new Map<string, number>();
    for (const item of items) {
        qtyByOrder.set(item.orderId, (qtyByOrder.get(item.orderId) ?? 0) + item.quantity);
    }

    for (const order of paidOrders) {
        const pay = paymentByOrder.get(order.id);
        const fee = pay?.providerFeeAmount ?? 0;
        const gross = order.totalAmount - order.refundedAmount;
        const net = (pay?.netReceivedAmount ?? Math.max(0, order.totalAmount - fee)) - order.refundedAmount;
        grossRevenue += gross;
        providerFees += fee;
        netRevenue += net;
        discountTotal += order.discountAmount;

        const dayKey = (order.paidAt ?? order.createdAt).toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
        const bucket = dayMap.get(dayKey) ?? { date: dayKey, orders: 0, tickets: 0, grossRevenue: 0, netRevenue: 0 };
        bucket.orders += 1;
        bucket.tickets += qtyByOrder.get(order.id) ?? 0;
        bucket.grossRevenue += gross;
        bucket.netRevenue += net;
        dayMap.set(dayKey, bucket);
    }

    const refundedAmount = orders.reduce((sum, o) => sum + (o.status === 'refunded' ? Math.max(o.refundedAmount, o.totalAmount) : o.refundedAmount), 0);
    const totalTicketsSold = paidOrders.reduce((sum, o) => sum + (qtyByOrder.get(o.id) ?? 0), 0);
    const paidTickets = issuedTickets.filter((t) => paidOrderIds.has(t.orderId) && (t.status === 'valid' || t.status === 'used'));
    const admittedTickets = paidTickets.filter((t) => t.status === 'used').length;
    const attendanceRate = paidTickets.length > 0 ? Math.round((admittedTickets / paidTickets.length) * 100) : 0;

    const revenueByType = new Map<string, { sold: number; revenue: number }>();
    for (const item of items) {
        if (!paidOrderIds.has(item.orderId)) continue;
        const current = revenueByType.get(item.ticketTypeId) ?? { sold: 0, revenue: 0 };
        current.sold += item.quantity;
        current.revenue += item.subtotalAmount;
        revenueByType.set(item.ticketTypeId, current);
    }

    const byTicketType = types.map((t) => {
        const stats = revenueByType.get(t.id) ?? { sold: t.soldCount, revenue: 0 };
        return {
            ticketTypeId: t.id,
            eventId: t.eventId,
            eventTitle: eventMap.get(t.eventId)?.title ?? 'Evento',
            name: t.name,
            kind: t.kind as TicketTypeKind,
            price: t.priceAmount,
            sold: scopedEventId ? stats.sold : Math.max(stats.sold, t.soldCount),
            quota: t.quota ?? null,
            revenue: stats.revenue,
        };
    });

    const couponStats = new Map<string, { couponId: string; code: string; discountType: TicketCouponDiscountType; discountValue: number; orders: number; discountTotal: number; revenueGenerated: number }>();
    for (const order of paidOrders) {
        if (!order.couponId) continue;
        const c = couponMap.get(order.couponId);
        if (!c) continue;
        const entry = couponStats.get(c.id) ?? {
            couponId: c.id,
            code: c.code,
            discountType: c.discountType as TicketCouponDiscountType,
            discountValue: c.discountValue,
            orders: 0,
            discountTotal: 0,
            revenueGenerated: 0,
        };
        entry.orders += 1;
        entry.discountTotal += order.discountAmount;
        entry.revenueGenerated += order.totalAmount;
        couponStats.set(c.id, entry);
    }

    const promoterBuckets = new Map<string, {
        promoterId: string;
        name: string;
        code: string;
        orders: number;
        ticketsSold: number;
        revenueGenerated: number;
        estimatedCommission: number;
    }>();
    for (const order of paidOrders) {
        if (!order.promoterId) continue;
        const p = promoterMap.get(order.promoterId);
        if (!p) continue;
        const meta = decodePromoterMeta(p.notes);
        const ticketQty = qtyByOrder.get(order.id) ?? 0;
        const bucket = promoterBuckets.get(p.id) ?? {
            promoterId: p.id,
            name: p.name,
            code: p.code,
            orders: 0,
            ticketsSold: 0,
            revenueGenerated: 0,
            estimatedCommission: 0,
        };
        bucket.orders += 1;
        bucket.ticketsSold += ticketQty;
        bucket.revenueGenerated += order.totalAmount;
        bucket.estimatedCommission = calculatePromoterCommission({
            ordersCount: bucket.orders,
            ticketsSold: bucket.ticketsSold,
            revenueGenerated: bucket.revenueGenerated,
            commissionType: meta.commissionType,
            commissionValue: meta.commissionValue,
        });
        promoterBuckets.set(p.id, bucket);
    }

    return {
        ok: true,
        rangeDays,
        eventId: scopedEventId,
        summary: {
            grossRevenue,
            providerFees,
            netRevenue,
            refundedAmount,
            paidOrders: paidOrders.length,
            totalTicketsSold,
            admittedTickets,
            attendanceRate,
            discountTotal,
        },
        byDay: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
        byTicketType,
        byCoupon: [...couponStats.values()].sort((a, b) => b.orders - a.orders),
        byPromoter: [...promoterBuckets.values()].sort((a, b) => b.revenueGenerated - a.revenueGenerated),
    };
}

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

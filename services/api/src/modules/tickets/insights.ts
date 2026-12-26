/** Cómo van las ventas de un organizador, de todos sus eventos o de uno. «Recibido» es lo que llega: sin la tarifa del medio de pago ni lo devuelto. */
import { and, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { buildInsights, dayStart, inInsightRange, insightRanges, insightRanking, normalizeTimezone, type InsightPeriod } from '@simple/utils';
import { db } from '../../db/index.js';
import { ticketCoupons, ticketEventDailyStats, ticketEvents, ticketOrderItems, ticketOrders, ticketPayments, ticketPromoters } from '../../db/schema/tickets.js';
import { viewsWithin } from '../platform/item-views.js';
import { TicketDomainError } from './events.js';
import { PAID_ORDER_STATUSES } from './pricing.js';

export async function ticketInsights(accountId: string, period: InsightPeriod, eventId: string | null = null, now = new Date()) {
    const timezone = normalizeTimezone(null);
    const { current, previous } = insightRanges(period, now, timezone);
    const events = await db.select({ id: ticketEvents.id, title: ticketEvents.title }).from(ticketEvents)
        .where(and(eq(ticketEvents.accountId, accountId), eventId ? eq(ticketEvents.id, eventId) : undefined));
    if (eventId && events.length === 0) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    // Se cuenta el día del pago. Los pedidos antiguos sin esa fecha usan la de compra.
    const paidAt = sql`coalesce(${ticketOrders.paidAt}, ${ticketOrders.createdAt})`;
    const between = (column: typeof ticketOrders.paidAt | typeof ticketOrders.createdAt) => and(gte(column, previous.start), lt(column, current.end));
    const mine = and(eq(ticketOrders.accountId, accountId), inArray(ticketOrders.status, PAID_ORDER_STATUSES), eventId ? eq(ticketOrders.eventId, eventId) : undefined);
    const [orders, firstBuys, visits] = await Promise.all([
        db.select({
            id: ticketOrders.id, eventId: ticketOrders.eventId, at: paidAt.mapWith(ticketOrders.createdAt), total: ticketOrders.totalAmount, refunded: ticketOrders.refundedAmount,
            source: ticketOrders.trafficSource, channel: ticketOrders.channel, coupon: ticketCoupons.code, promoter: ticketPromoters.name,
            fee: ticketPayments.providerFeeAmount, net: ticketPayments.netReceivedAmount,
        }).from(ticketOrders)
            .leftJoin(ticketPayments, eq(ticketPayments.orderId, ticketOrders.id))
            .leftJoin(ticketCoupons, eq(ticketCoupons.id, ticketOrders.couponId))
            .leftJoin(ticketPromoters, eq(ticketPromoters.id, ticketOrders.promoterId))
            .where(and(mine, or(between(ticketOrders.paidAt), and(isNull(ticketOrders.paidAt), between(ticketOrders.createdAt))))),
        db.select({ at: sql`min(${paidAt})`.mapWith(ticketOrders.createdAt) }).from(ticketOrders).where(mine).groupBy(sql`lower(${ticketOrders.buyerEmail})`),
        events.length ? db.select({ day: ticketEventDailyStats.day, views: ticketEventDailyStats.views }).from(ticketEventDailyStats)
            .where(inArray(ticketEventDailyStats.eventId, events.map((event) => event.id))) : [],
    ]);
    // Un pedido puede tener más de un intento de pago: vale una sola vez.
    const sales = [...new Map(orders.map((order) => [order.id, order])).values()].map((order) => ({ ...order, received: (order.net ?? Math.max(0, order.total - (order.fee ?? 0))) - order.refunded }));
    const items = sales.length ? await db.select({ orderId: ticketOrderItems.orderId, typeId: ticketOrderItems.ticketTypeId, name: ticketOrderItems.ticketTypeNameSnapshot, quantity: ticketOrderItems.quantity, total: ticketOrderItems.subtotalAmount })
        .from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, sales.map((order) => order.id))) : [];
    const orderOf = new Map(sales.map((order) => [order.id, order]));
    const quantityOf = new Map<string, number>();
    for (const item of items) quantityOf.set(item.orderId, (quantityOf.get(item.orderId) ?? 0) + item.quantity);
    const titles = new Map(events.map((event) => [event.id, event.title]));
    const views = visits.map((row) => ({ at: dayStart(row.day, timezone), views: row.views }));

    return buildInsights({
        period, now, timezone,
        totalsOf: (range) => {
            const rows = sales.filter((order) => inInsightRange(order.at as Date, range));
            const received = rows.reduce((sum, order) => sum + order.received, 0);
            return {
                received,
                tickets: rows.reduce((sum, order) => sum + (quantityOf.get(order.id) ?? 0), 0),
                orders: rows.length,
                averageOrder: rows.length ? Math.round(received / rows.length) : 0,
                newBuyers: firstBuys.filter((row) => inInsightRange(row.at as Date | null, range)).length,
                visits: viewsWithin(views, range),
            };
        },
        listsOf: (range) => {
            const rows = sales.filter((order) => inInsightRange(order.at as Date, range));
            const rank = (list: typeof rows, keyOf: (order: (typeof rows)[number]) => string, labelOf = keyOf) => insightRanking(list, keyOf, (order) => ({ label: labelOf(order), count: quantityOf.get(order.id) ?? 0, amount: order.received }));
            return {
                events: rank(rows, (order) => order.eventId, (order) => titles.get(order.eventId) ?? 'Evento'),
                types: insightRanking(items.filter((item) => inInsightRange(orderOf.get(item.orderId)?.at as Date, range)), (item) => item.typeId, (item) => {
                    const event = eventId ? null : titles.get(orderOf.get(item.orderId)!.eventId);
                    return { label: event ? `${item.name}, ${event}` : item.name, count: item.quantity, amount: item.total };
                }),
                sources: rank(rows, (order) => (order.channel === 'online' ? order.source ?? 'directo' : 'puerta')),
                promoters: rank(rows.filter((order) => order.promoter), (order) => order.promoter!),
                coupons: rank(rows.filter((order) => order.coupon), (order) => order.coupon!),
            };
        },
    });
}

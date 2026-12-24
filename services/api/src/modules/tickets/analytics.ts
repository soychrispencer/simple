import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEventDailyStats, ticketEvents, ticketOrders, ticketTypes } from '../../db/schema/tickets.js';
import { PAID_ORDER_STATUSES } from './pricing.js';
import { TicketDomainError } from './utils.js';
import type { TicketFunnelResponse } from '@simple/types';

export function normalizeTrafficSource(value?: string | null): string {
    return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'directo';
}

export async function trackEventActivity(slug: string, kind: 'view' | 'checkout_start', source?: string | null): Promise<void> {
    const [event] = await db.select({ id: ticketEvents.id }).from(ticketEvents)
        .where(and(eq(ticketEvents.slug, slug.trim().toLowerCase()), inArray(ticketEvents.status, ['published', 'sold_out', 'sales_paused'])));
    if (!event) return;
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' });
    const views = kind === 'view' ? 1 : 0;
    await db.insert(ticketEventDailyStats).values({ eventId: event.id, day, source: normalizeTrafficSource(source), views, checkoutStarts: 1 - views })
        .onConflictDoUpdate({
            target: [ticketEventDailyStats.eventId, ticketEventDailyStats.day, ticketEventDailyStats.source],
            set: { views: sql`${ticketEventDailyStats.views} + ${views}`, checkoutStarts: sql`${ticketEventDailyStats.checkoutStarts} + ${1 - views}` },
        });
}

export async function getEventFunnel(accountId: string, eventId: string): Promise<TicketFunnelResponse> {
    const [event] = await db.select().from(ticketEvents).where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const paid = sql`${ticketOrders.status} IN (${sql.join(PAID_ORDER_STATUSES.map((s) => sql`${s}`), sql`, `)})`;
    const [stats, orders, types, [recent]] = await Promise.all([
        db.select({
            source: ticketEventDailyStats.source,
            views: sql<number>`SUM(${ticketEventDailyStats.views})::int`,
            starts: sql<number>`SUM(${ticketEventDailyStats.checkoutStarts})::int`,
        }).from(ticketEventDailyStats).where(eq(ticketEventDailyStats.eventId, eventId)).groupBy(ticketEventDailyStats.source),
        db.select({
            source: sql<string>`COALESCE(${ticketOrders.trafficSource}, 'directo')`,
            total: sql<number>`COUNT(*)::int`,
            paid: sql<number>`COUNT(*) FILTER (WHERE ${paid})::int`,
            revenue: sql<number>`COALESCE(SUM(${ticketOrders.totalAmount} - ${ticketOrders.refundedAmount}) FILTER (WHERE ${paid}), 0)::int`,
        }).from(ticketOrders).where(and(eq(ticketOrders.eventId, eventId), eq(ticketOrders.channel, 'online'))).groupBy(sql`1`),
        db.select().from(ticketTypes).where(and(eq(ticketTypes.eventId, eventId), eq(ticketTypes.isActive, true))),
        db.select({ sold: sql<number>`COALESCE(SUM(oi.quantity), 0)::int` }).from(ticketOrders)
            .innerJoin(sql`ticket_order_items oi`, sql`oi.order_id = ${ticketOrders.id}`)
            .where(and(eq(ticketOrders.eventId, eventId), paid, sql`${ticketOrders.paidAt} > now() - interval '7 days'`)),
    ]);
    const sources = new Map<string, TicketFunnelResponse['bySource'][number]>();
    const at = (source: string) => {
        const row = sources.get(source) ?? { source, views: 0, checkoutStarts: 0, paidOrders: 0, revenue: 0 };
        sources.set(source, row);
        return row;
    };
    for (const s of stats) Object.assign(at(s.source), { views: s.views, checkoutStarts: s.starts });
    for (const o of orders) Object.assign(at(o.source), { paidOrders: o.paid, revenue: o.revenue });
    const views = stats.reduce((sum, s) => sum + s.views, 0);
    const paidOrders = orders.reduce((sum, o) => sum + o.paid, 0);

    const capacity = types.reduce((sum, t) => sum + t.quota, 0);
    const sold = types.reduce((sum, t) => sum + t.soldCount, 0);
    const now = Date.now();
    const firstDay = Math.max(1, Math.min(7, (now - (event.publishedAt ?? event.createdAt).getTime()) / 86_400_000));
    const perDay = (recent?.sold ?? 0) / firstDay;
    const daysLeft = ((event.salesEndAt ?? event.startsAt).getTime() - now) / 86_400_000;
    const daysToSellOut = perDay > 0 ? (capacity - sold) / perDay : Infinity;
    return {
        ok: true,
        views,
        checkoutStarts: stats.reduce((sum, s) => sum + s.starts, 0),
        orders: orders.reduce((sum, o) => sum + o.total, 0),
        paidOrders,
        conversionRate: views > 0 ? Math.min(100, Math.round((paidOrders / views) * 1000) / 10) : 0,
        forecast: daysLeft > 0 && ['published', 'sold_out', 'sales_paused'].includes(event.status) ? {
            perDay: Math.round(perDay * 10) / 10,
            projectedTotal: Math.min(capacity, Math.round(sold + perDay * daysLeft)),
            capacity,
            sellOutDate: sold < capacity && daysToSellOut <= daysLeft ? new Date(now + daysToSellOut * 86_400_000).toISOString() : null,
        } : null,
        bySource: [...sources.values()].sort((a, b) => b.revenue - a.revenue || b.views - a.views).slice(0, 20),
    };
}

/** «Este mes» de un local. Vendido es lo mismo que en Estadísticas: cobros vigentes, no anulados ni devueltos, sin propinas. */
import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { buildInsights, dayStart, inInsightRange, insightRanges } from '@simple/utils';
import { restoOrderItems, restoOrders, restoPayments } from '../../../db/schema/resto.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

export async function getMonthInsights(db: any, actor: RestoActor, location: RestoLocationRow, now: Date = new Date()) {
    requirePermission(actor, 'sales:read');
    const { timezone } = location;
    const { current, previous } = insightRanges('month', now, timezone);
    const between = (column: any) => and(gte(column, previous.start), lt(column, current.end));
    const dayOf = (column: any) => sql<string>`to_char(${column} at time zone ${timezone}, 'YYYY-MM-DD')`;
    const [payments, items] = await Promise.all([
        db.select({
            day: dayOf(restoPayments.capturedAt),
            sales: sql<number>`sum(${restoPayments.amountMinor})::float8`,
            tips: sql<number>`sum(${restoPayments.tipMinor})::float8`,
            payments: sql<number>`count(*)::int`,
        }).from(restoPayments)
            .where(and(eq(restoPayments.locationId, location.id), eq(restoPayments.status, 'captured'), between(restoPayments.capturedAt)))
            .groupBy(sql`1`),
        db.select({ day: dayOf(restoOrders.paidAt), units: sql<number>`sum(${restoOrderItems.quantity})::int` }).from(restoOrderItems)
            .innerJoin(restoOrders, eq(restoOrders.id, restoOrderItems.orderId))
            .where(and(eq(restoOrders.locationId, location.id), between(restoOrders.paidAt)))
            .groupBy(sql`1`),
    ]) as [Array<{ day: string; sales: number; tips: number; payments: number }>, Array<{ day: string; units: number }>];
    return buildInsights({
        period: 'month', now, timezone,
        totalsOf: (range) => {
            const within = <T extends { day: string }>(rows: T[]) => rows.filter((row) => inInsightRange(dayStart(row.day, timezone), range));
            const days = within(payments);
            const [sales, count] = [days.reduce((sum, row) => sum + row.sales, 0), days.reduce((sum, row) => sum + row.payments, 0)];
            return {
                sales,
                payments: count,
                average: count ? Math.round(sales / count) : 0,
                units: within(items).reduce((sum, row) => sum + row.units, 0),
                tips: days.reduce((sum, row) => sum + row.tips, 0),
            };
        },
        listsOf: () => ({}),
    });
}

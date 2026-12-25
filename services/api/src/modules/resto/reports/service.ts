import { and, desc, eq, gte, isNotNull, lt, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
    restoOrderItems,
    restoOrders,
    restoPaymentOrders,
    restoPayments,
    type RestoPaymentMethod,
} from '../../../db/schema/resto.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

export const MAX_REPORT_DAYS = 92;
const TOP_PRODUCTS = 10;
const DAY_MS = 24 * 60 * 60_000;

export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa una fecha como 2026-12-21.')
    .refine((value) => {
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
    }, 'Esa fecha no existe.');

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

export const reportRangeSchema = z.object({ from: dateSchema, to: dateSchema })
    .refine(({ from, to }) => from <= to, 'La fecha inicial debe ser anterior a la final.')
    .refine(({ from, to }) => daysBetween(from, to) <= MAX_REPORT_DAYS, `Elige hasta ${MAX_REPORT_DAYS} días.`);
export type ReportRange = z.infer<typeof reportRangeSchema>;

export type SalesReportDto = {
    range: ReportRange & { timezone: string; days: number };
    currency: string;
    /** Cobros vigentes: un cobro anulado deja de contar en el día en que se cobró. */
    sales: { totalMinor: number; paymentCount: number; averageMinor: number | null; deliveryFeeMinor: number; discountMinor: number };
    /** Propinas cobradas: son del equipo y no suman a la venta. */
    tipsMinor: number;
    /** Período anterior del mismo largo; si el actual sigue en curso, hasta la misma hora. */
    previous: { from: string; to: string; totalMinor: number; partial: boolean };
    byMethod: Array<{ method: RestoPaymentMethod; totalMinor: number; count: number }>;
    byChannel: Array<{ channel: string; totalMinor: number; count: number }>;
    /** Un solo día se detalla por hora (`00`…`23`); varios, por fecha. Solo trae los tramos con ventas. */
    granularity: 'hour' | 'day';
    series: Array<{ key: string; totalMinor: number; count: number }>;
    topProducts: Array<{ name: string; quantity: number; totalMinor: number }>;
    /** Desde que el local toma el pedido hasta que lo marca listo. */
    preparation: { averageSeconds: number | null; orderCount: number };
    orders: { received: number; cancelled: number };
};

/** Fecha de hoy (`YYYY-MM-DD`) en la zona horaria del local. */
export function localDate(timezone: string, at: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

/** Reporte de un local. Los días se cortan a medianoche en su zona horaria. */
export async function getSalesReport(db: any, actor: RestoActor, location: RestoLocationRow, range: ReportRange, now: Date = new Date()): Promise<SalesReportDto> {
    requirePermission(actor, 'sales:read');
    const { timezone } = location;
    const days = daysBetween(range.from, range.to);
    const today = localDate(timezone, now);
    const partial = range.from <= today && today <= range.to;
    const previousFrom = addDays(range.from, -days);

    const nowIso = now.toISOString();
    const midnight = (date: string) => sql`(${date}::timestamp at time zone ${timezone})`;
    const start = midnight(range.from);
    const end = midnight(addDays(range.to, 1));
    // "Hoy a las 15:00" se compara con ayer hasta las 15:00, no con el día completo.
    const previousEnd = partial
        ? sql`((${nowIso}::timestamptz at time zone ${timezone} - make_interval(days => ${days}::int)) at time zone ${timezone})`
        : start;

    const within = (column: any) => and(gte(column, start), lt(column, end));
    const captured = and(eq(restoPayments.locationId, location.id), eq(restoPayments.status, 'captured'));
    const total = sql<number>`coalesce(sum(${restoPayments.amountMinor}), 0)::float8`;
    const count = sql<number>`count(*)::int`;
    const granularity = days === 1 ? 'hour' as const : 'day' as const;
    const bucket = sql<string>`to_char(${restoPayments.capturedAt} at time zone ${timezone}, ${sql.raw(granularity === 'hour' ? "'HH24'" : "'YYYY-MM-DD'")})`;
    const productKey = sql`coalesce(${restoOrderItems.productId}::text, ${restoOrderItems.name})`;
    const quantity = sql<number>`sum(${restoOrderItems.quantity})::int`;

    const [byMethod, byChannel, series, [previous], [fees], topProducts, [preparation], [orders]] = await Promise.all([
        db.select({ method: restoPayments.method, totalMinor: total, tipsMinor: sql<number>`coalesce(sum(${restoPayments.tipMinor}), 0)::float8`, count }).from(restoPayments)
            .where(and(captured, within(restoPayments.capturedAt)))
            .groupBy(restoPayments.method).orderBy(desc(total)),
        db.select({
            channel: restoOrders.channel,
            totalMinor: sql<number>`sum(${restoPaymentOrders.amountMinor})::float8`,
            count: sql<number>`count(distinct ${restoOrders.id})::int`,
        }).from(restoPayments)
            .innerJoin(restoPaymentOrders, eq(restoPaymentOrders.paymentId, restoPayments.id))
            .innerJoin(restoOrders, eq(restoOrders.id, restoPaymentOrders.orderId))
            .where(and(captured, within(restoPayments.capturedAt)))
            .groupBy(restoOrders.channel).orderBy(restoOrders.channel),
        db.select({ key: bucket, totalMinor: total, count }).from(restoPayments)
            .where(and(captured, within(restoPayments.capturedAt)))
            .groupBy(sql`1`).orderBy(sql`1`),
        db.select({ totalMinor: total }).from(restoPayments)
            .where(and(captured, gte(restoPayments.capturedAt, midnight(previousFrom)), lt(restoPayments.capturedAt, previousEnd))),
        db.select({
            totalMinor: sql<number>`coalesce(sum(${restoOrders.deliveryFeeMinor}), 0)::float8`,
            discountMinor: sql<number>`coalesce(sum(${restoOrders.discountMinor}), 0)::float8`,
        }).from(restoOrders)
            .where(and(eq(restoOrders.locationId, location.id), within(restoOrders.paidAt))),
        db.select({
            name: sql<string>`max(${restoOrderItems.name})`,
            quantity,
            totalMinor: sql<number>`sum(${restoOrderItems.lineTotalMinor})::float8`,
        }).from(restoOrderItems)
            .innerJoin(restoOrders, eq(restoOrders.id, restoOrderItems.orderId))
            .where(and(eq(restoOrders.locationId, location.id), within(restoOrders.paidAt)))
            .groupBy(productKey)
            .orderBy(desc(quantity), desc(sql`sum(${restoOrderItems.lineTotalMinor})`), sql`max(${restoOrderItems.name})`)
            .limit(TOP_PRODUCTS),
        db.select({
            averageSeconds: sql<number | null>`avg(extract(epoch from (${restoOrders.readyAt} - ${restoOrders.acceptedAt})))::float8`,
            orderCount: count,
        }).from(restoOrders).where(and(
            eq(restoOrders.locationId, location.id),
            ne(restoOrders.status, 'cancelled'),
            isNotNull(restoOrders.acceptedAt),
            within(restoOrders.readyAt),
            // Pasar directo a "listo" o "entregado" guarda la misma hora: no es una preparación medida.
            sql`${restoOrders.readyAt} > ${restoOrders.acceptedAt}`,
        )),
        db.select({
            received: count,
            cancelled: sql<number>`(count(*) filter (where ${restoOrders.status} = 'cancelled'))::int`,
        }).from(restoOrders).where(and(eq(restoOrders.locationId, location.id), within(restoOrders.placedAt))),
    ]);

    const totalMinor = byMethod.reduce((sum: number, row: { totalMinor: number }) => sum + row.totalMinor, 0);
    const paymentCount = byMethod.reduce((sum: number, row: { count: number }) => sum + row.count, 0);
    return {
        range: { ...range, timezone, days },
        currency: location.currency,
        sales: { totalMinor, paymentCount, averageMinor: paymentCount ? Math.round(totalMinor / paymentCount) : null, deliveryFeeMinor: fees.totalMinor, discountMinor: fees.discountMinor },
        tipsMinor: byMethod.reduce((sum: number, row: { tipsMinor: number }) => sum + row.tipsMinor, 0),
        previous: { from: previousFrom, to: addDays(range.from, -1), totalMinor: previous.totalMinor, partial },
        byMethod: byMethod.map(({ method, totalMinor: amount, count: payments }: { method: RestoPaymentMethod; totalMinor: number; count: number }) => ({ method, totalMinor: amount, count: payments })),
        byChannel,
        granularity,
        series,
        topProducts,
        preparation: { averageSeconds: preparation.averageSeconds === null ? null : Math.round(preparation.averageSeconds), orderCount: preparation.orderCount },
        orders,
    };
}

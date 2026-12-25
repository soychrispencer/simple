import { and, eq, gte, lt, ne, sql } from 'drizzle-orm';
import { restoOffers, restoOrderItems, restoOrders, restoPayments, restoProducts } from '../../../db/schema/resto.js';
import { getProductCosts } from '../inventory/service.js';
import { tracksStock } from '../inventory/stock.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { localDateTime } from '../shared/zoned.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

const DAY_MS = 24 * 60 * 60_000;
const WEEKS = 8;
const MIN_WEEKS = 3;
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

export type ForecastDto = {
    date: string;
    /** Cuántas semanas con ventas se promediaron. Menos de 3 no alcanza para estimar. */
    weeks: number;
    enough: boolean;
    expectedMinor: number;
    /** Lo que se esperaba llevar a esta hora. */
    expectedSoFarMinor: number;
    actualMinor: number;
    hours: Array<{ hour: number; expectedMinor: number; actualMinor: number }>;
};

/** Venta esperada: promedio del mismo día de la semana. Es una cuenta simple y explicable, no IA. */
export async function getForecast(db: any, actor: RestoActor, location: RestoLocationRow, now = new Date()): Promise<ForecastDto> {
    requirePermission(actor, 'sales:read');
    const local = localDateTime(now, location.timezone);
    const date = local.slice(0, 10);
    const day = sql<string>`to_char(${restoPayments.capturedAt} at time zone ${location.timezone}, 'YYYY-MM-DD')`;
    const rows: Array<{ day: string; hour: number; totalMinor: number }> = await db.select({
        day, hour: sql<number>`extract(hour from ${restoPayments.capturedAt} at time zone ${location.timezone})::int`, totalMinor: sql<number>`sum(${restoPayments.amountMinor})::float8`,
    }).from(restoPayments).where(and(
        eq(restoPayments.locationId, location.id), eq(restoPayments.status, 'captured'), gte(restoPayments.capturedAt, new Date(now.getTime() - (WEEKS * 7 + 1) * DAY_MS)),
        sql`extract(dow from ${restoPayments.capturedAt} at time zone ${location.timezone}) = extract(dow from ${date}::date)`,
    )).groupBy(sql`1`, sql`2`);
    const past = rows.filter((row) => row.day < date);
    // Un día cerrado no baja el promedio.
    const weeks = new Set(past.map((row) => row.day)).size;
    const hours = Array.from({ length: 24 }, (_, hour) => ({
        hour,
        expectedMinor: weeks ? Math.round(past.filter((row) => row.hour === hour).reduce((sum, row) => sum + row.totalMinor, 0) / weeks) : 0,
        actualMinor: rows.filter((row) => row.day === date && row.hour === hour).reduce((sum, row) => sum + row.totalMinor, 0),
    }));
    const current = Number(local.slice(11, 13));
    const elapsed = Number(local.slice(14, 16)) / 60;
    return {
        date, weeks, enough: weeks >= MIN_WEEKS,
        expectedMinor: hours.reduce((sum, row) => sum + row.expectedMinor, 0),
        expectedSoFarMinor: Math.round(hours.reduce((sum, row) => sum + row.expectedMinor * (row.hour < current ? 1 : row.hour === current ? elapsed : 0), 0)),
        actualMinor: hours.reduce((sum, row) => sum + row.actualMinor, 0),
        hours: hours.filter((row) => row.expectedMinor > 0 || row.actualMinor > 0),
    };
}

export type ProductAdvice = 'star' | 'promote' | 'adjust' | 'remove' | 'none';
export type ProductPerformanceDto = {
    days: number;
    unitsSold: number;
    /** Con pocas ventas, cualquier consejo sería azar. */
    enough: boolean;
    withoutCost: number;
    products: Array<{ productId: string; name: string; units: number; totalMinor: number; marginMinor: number | null; marginPercent: number | null; advice: ProductAdvice }>;
};

/** Clasifica cruzando cuánto se vende con cuánto deja cada unidad. */
export function classify(items: Array<{ units: number; marginMinor: number | null; isNew: boolean }>): ProductAdvice[] {
    const measured = items.filter((item) => item.marginMinor !== null && item.units > 0);
    const units = measured.reduce((sum, item) => sum + item.units, 0);
    const averageMargin = units ? measured.reduce((sum, item) => sum + (item.marginMinor as number) * item.units, 0) / units : 0;
    // Regla habitual de ingeniería de menú: popular = al menos 70 % de lo que vendería si todo se vendiera parejo.
    const popular = items.length ? (items.reduce((sum, item) => sum + item.units, 0) / items.length) * 0.7 : 0;
    return items.map(({ units: sold, marginMinor, isNew }) => {
        if (sold === 0) return isNew ? 'none' : 'remove';
        if (marginMinor === null || measured.length < 3) return 'none';
        const good = marginMinor >= averageMargin;
        if (sold >= popular) return good ? 'star' : 'adjust';
        return isNew ? 'none' : good ? 'promote' : 'remove';
    });
}

export async function getProductPerformance(db: any, actor: RestoActor, location: RestoLocationRow, days = 30, now = new Date()): Promise<ProductPerformanceDto> {
    requirePermission(actor, 'sales:read');
    const settings = parseLocationSettings(location.settings);
    const since = new Date(now.getTime() - days * DAY_MS);
    const withCosts = isRestoFeatureEnabled(settings, 'inventory') && tracksStock(location);
    const [products, sold, costs] = await Promise.all([
        db.select({ id: restoProducts.id, name: restoProducts.name, createdAt: restoProducts.createdAt }).from(restoProducts)
            .innerJoin(restoOffers, and(eq(restoOffers.productId, restoProducts.id), eq(restoOffers.locationId, location.id)))
            .where(and(eq(restoProducts.accountId, actor.businessId), eq(restoProducts.status, 'published'))) as Promise<Array<{ id: string; name: string; createdAt: Date }>>,
        db.select({ productId: restoOrderItems.productId, units: sql<number>`sum(${restoOrderItems.quantity})::int`, totalMinor: sql<number>`sum(${restoOrderItems.lineTotalMinor})::float8` })
            .from(restoOrderItems).innerJoin(restoOrders, eq(restoOrders.id, restoOrderItems.orderId))
            .where(and(eq(restoOrders.locationId, location.id), ne(restoOrders.status, 'cancelled'), gte(restoOrders.paidAt, since), lt(restoOrders.paidAt, now)))
            .groupBy(restoOrderItems.productId) as Promise<Array<{ productId: string | null; units: number; totalMinor: number }>>,
        withCosts ? getProductCosts(db, actor, location) : Promise.resolve([]),
    ]);
    const items = products.map((product) => {
        const sale = sold.find((row) => row.productId === product.id);
        const cost = costs.find((row) => row.productId === product.id);
        return { productId: product.id, name: product.name, units: sale?.units ?? 0, totalMinor: sale?.totalMinor ?? 0, marginMinor: cost?.marginMinor ?? null, marginPercent: cost?.marginPercent ?? null, isNew: product.createdAt > since };
    });
    const unitsSold = items.reduce((sum, item) => sum + item.units, 0);
    const enough = unitsSold >= 30;
    const advice = classify(items);
    return {
        days, unitsSold, enough, withoutCost: items.filter((item) => item.marginMinor === null).length,
        products: items.map(({ isNew: _isNew, ...item }, index) => ({ ...item, advice: enough ? advice[index] : 'none' as const })).sort((a, b) => b.units - a.units || a.name.localeCompare(b.name)),
    };
}

export { addDays };

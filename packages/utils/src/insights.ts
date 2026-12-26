/** Estadísticas de un negocio: los períodos, con qué se comparan y cómo se dicen. Las usan todas las apps, en el servidor y en pantalla. */
import { addDaysToKey, dateKey, dayStart, monthStart, zonedParts } from './calendar-date.js';

export const INSIGHT_PERIODS = ['month', 'last_month', 'quarter', 'year'] as const;
export type InsightPeriod = (typeof INSIGHT_PERIODS)[number];
export const isInsightPeriod = (value: unknown): value is InsightPeriod => (INSIGHT_PERIODS as readonly unknown[]).includes(value);

export type InsightRange = { start: Date; end: Date };
export type InsightBucket = InsightRange & { key: string; label: string; current: boolean };

const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEK_STARTS = [1, 8, 15, 22, 29];
const pad = (value: number) => String(value).padStart(2, '0');
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * El período, el anterior con el que se compara y los tramos del gráfico.
 * Un período en curso se compara hasta el mismo día del anterior: el 10 de mayo contra el 1 al 10 de abril.
 */
export function insightRanges(period: InsightPeriod, now: Date, timezone: string) {
    const months = period === 'year' ? 12 : period === 'quarter' ? 3 : 1;
    const last = period === 'last_month' ? -1 : 0;
    const first = last - months + 1;
    const tomorrow = dayStart(addDaysToKey(dateKey(now, timezone), 1), timezone);
    const start = monthStart(now, timezone, first);
    const end = monthStart(now, timezone, last + 1);

    let previousEnd = start;
    if (last === 0) {
        const from = monthStart(now, timezone, last - months);
        const { year, month } = zonedParts(from, timezone);
        const day = Math.min(zonedParts(now, timezone).day, daysIn(year, month));
        previousEnd = dayStart(addDaysToKey(`${year}-${pad(month)}-${pad(day)}`, 1), timezone);
    }

    const buckets: InsightBucket[] = [];
    if (months === 1) {
        const { year, month } = zonedParts(start, timezone);
        const lastDay = daysIn(year, month);
        const at = (day: number) => (day > lastDay ? end : dayStart(`${year}-${pad(month)}-${pad(day)}`, timezone));
        for (const from of WEEK_STARTS.filter((day) => day <= lastDay)) {
            const to = Math.min(from + 6, lastDay);
            const range = { start: at(from), end: at(to + 1) };
            buckets.push({ ...range, key: `${year}-${pad(month)}-${pad(from)}`, label: from === to ? String(from) : `${from}–${to}`, current: now >= range.start && now < range.end });
        }
    } else {
        for (let offset = first; offset <= last; offset += 1) {
            const range = { start: monthStart(now, timezone, offset), end: monthStart(now, timezone, offset + 1) };
            const key = dateKey(range.start, timezone).slice(0, 7);
            buckets.push({ ...range, key, label: SHORT_MONTHS[Number(key.slice(5)) - 1]!, current: offset === 0 });
        }
    }
    return {
        current: { start, end: last === 0 ? tomorrow : end },
        previous: { start: monthStart(now, timezone, first - months), end: previousEnd },
        buckets,
    };
}

export const inInsightRange = (date: Date | null | undefined, range: InsightRange) => Boolean(date && date >= range.start && date < range.end);

/** Las barras del período: cada tramo con los valores que diga la app. */
export function insightSeries<T extends object>(buckets: InsightBucket[], valuesOf: (range: InsightRange) => T) {
    return buckets.map(({ key, label, current, ...range }) => ({ key, label, current, ...valuesOf(range) }));
}

/** Suma por grupo y ordena de mayor a menor: qué se vende más, de dónde vienen, quién compra más. */
export function insightRanking<R>(rows: R[], keyOf: (row: R) => string, of: (row: R) => { label: string; count: number; amount: number }, limit = 6): InsightRank[] {
    const map = new Map<string, InsightRank>();
    for (const row of rows) {
        const key = keyOf(row);
        const { label, count, amount } = of(row);
        const item = map.get(key) ?? { key, label, count: 0, amount: 0 };
        item.count += count;
        item.amount += amount;
        map.set(key, item);
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount || b.count - a.count || a.label.localeCompare(b.label, 'es')).slice(0, limit);
}
export type InsightRank = { key: string; label: string; count: number; amount: number };

/** Lo que responde el servidor de cada app. `lists` son los detalles del período. */
export type BusinessInsights<Total extends string = string, List extends string = string> = {
    period: InsightPeriod;
    /** Primer día del período con que se compara, para nombrarlo en pantalla. */
    previousStart: string;
    totals: Record<Total, number>;
    previous: Record<Total, number>;
    series: Array<{ key: string; label: string; current: boolean } & Record<Total, number>>;
    lists: Record<List, InsightRank[]>;
};

/** Arma la respuesta con una sola definición de cada número: la misma para el período, el anterior y cada barra. */
export function buildInsights<Total extends string, List extends string>({ period, now, timezone, totalsOf, listsOf }: {
    period: InsightPeriod;
    now: Date;
    timezone: string;
    totalsOf: (range: InsightRange) => Record<Total, number>;
    listsOf: (range: InsightRange) => Record<List, InsightRank[]>;
}): BusinessInsights<Total, List> {
    const { current, previous, buckets } = insightRanges(period, now, timezone);
    return {
        period,
        previousStart: dateKey(previous.start, timezone),
        totals: totalsOf(current),
        previous: totalsOf(previous),
        series: insightSeries(buckets, totalsOf) as BusinessInsights<Total, List>['series'],
        lists: listsOf(current),
    };
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] ?? '';
type Compared = { period: InsightPeriod; previousStart: string };

export const INSIGHT_PERIOD_TABS: ReadonlyArray<{ id: InsightPeriod; label: string }> = [
    { id: 'month', label: 'Este mes' },
    { id: 'last_month', label: 'Mes pasado' },
    { id: 'quarter', label: '3 meses' },
    { id: 'year', label: '12 meses' },
];

/** «1 cita», «12 citas». */
export const countOf = (count: number, one: string, many: string) => `${count.toLocaleString('es-CL')} ${count === 1 ? one : many}`;

/** Con qué se compara, para terminar la frase «12% más…». */
export function comparedTo({ period, previousStart }: Compared): string {
    if (period === 'month') return `que a esta fecha en ${monthName(previousStart)}`;
    if (period === 'last_month') return `que en ${monthName(previousStart)}`;
    return period === 'quarter' ? 'que los 3 meses anteriores' : 'que el año anterior';
}

/** Las fechas con que se compara, para decirlo una vez en la tarjeta. */
export function comparedRange({ period, previousStart }: Compared): string {
    if (period === 'month') return `Comparado con los mismos días de ${monthName(previousStart)}`;
    if (period === 'last_month') return `Comparado con ${monthName(previousStart)}`;
    return period === 'quarter' ? 'Comparado con los 3 meses anteriores' : 'Comparado con el año anterior';
}

/** Cómo se llama cada barra: «por semana» o «por mes». */
export const insightStep = (period: InsightPeriod) => (period === 'month' || period === 'last_month' ? 'por semana' : 'por mes');

/** Las columnas del gráfico, con el nombre completo de cada tramo: «del 8 al 14 de diciembre». */
export function insightColumns<R extends { key: string; label: string; current: boolean }>(series: R[], amountOf: (row: R) => number, textOf: (amount: number) => string) {
    return series.map((row) => {
        const [from, to] = row.label.split('–');
        const amount = amountOf(row);
        return {
            key: row.key,
            label: row.label,
            name: row.key.length > 7 ? `${to ? `del ${from} al ${to}` : `el ${from}`} de ${monthName(row.key)}` : `en ${monthName(row.key)}`,
            amount,
            text: textOf(amount),
            strong: row.current || undefined,
        };
    });
}

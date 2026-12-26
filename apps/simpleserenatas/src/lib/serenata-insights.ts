import { buildInsights, dayStart, inInsightRange, insightRanking, type InsightPeriod, type InsightRange } from '@simple/utils';
import { eventDateYmd } from './serenata-dates';
import type { Serenata } from './serenatas-api';

/** Cómo va un mariachi. Una serenata cuenta el día que se toca, y suma dinero cuando ya se realizó. */
export function serenataInsights(serenatas: Serenata[], period: InsightPeriod, timezone: string, now = new Date()) {
    const dated = serenatas.flatMap((item) => {
        const day = eventDateYmd(item.eventDate);
        return day ? [{ ...item, at: dayStart(day, timezone) }] : [];
    });
    const done = (range: InsightRange) => dated.filter((item) => item.status === 'completed' && inInsightRange(item.at, range));
    return buildInsights({
        period, now, timezone,
        totalsOf: (range) => {
            const rows = done(range);
            const earned = rows.reduce((sum, item) => sum + (item.price ?? 0), 0);
            const paid = rows.filter((item) => (item.price ?? 0) > 0).length;
            const rated = rows.filter((item) => item.clientRating != null);
            return {
                earned,
                completed: rows.length,
                average: paid ? Math.round(earned / paid) : 0,
                fromApp: rows.filter((item) => item.source === 'platform_lead').length,
                cancelled: dated.filter((item) => item.status === 'cancelled' && inInsightRange(item.at, range)).length,
                rating: rated.length ? Math.round((rated.reduce((sum, item) => sum + (item.clientRating ?? 0), 0) / rated.length) * 10) / 10 : 0,
            };
        },
        listsOf: (range) => {
            const rows = done(range);
            const rank = (keyOf: (item: (typeof rows)[number]) => string) => insightRanking(rows, keyOf, (item) => ({ label: keyOf(item), count: 1, amount: item.price ?? 0 }));
            return {
                sources: rank((item) => (item.source === 'platform_lead' ? 'Por Simple' : 'Clientes tuyos')),
                places: rank((item) => item.comuna ?? 'Sin comuna'),
            };
        },
    });
}

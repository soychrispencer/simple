/** Cómo le va a un creador en un período. «Ganado» es lo que recibe: sin devoluciones, pagos rechazados ni lo que él le paga a Simple. */
import { buildInsights, inInsightRange, insightRanking, normalizeTimezone, type InsightPeriod } from '@simple/utils';

export type FansEntry = { entryType: string; status: string; netAmount: number; payerUserId: string | null; createdAt: Date };
export type FansSubscription = { status: string; startedAt: Date; expiresAt: Date };

const PLATFORM_TYPES = new Set(['saas_plan', 'capacity_pack', 'featured_boost']);
export const isCreatorIncome = (entry: Pick<FansEntry, 'entryType' | 'status'>) => !PLATFORM_TYPES.has(entry.entryType) && entry.status !== 'refunded' && entry.status !== 'chargeback';

const KINDS: Record<string, string> = {
    subscription: 'Suscripciones', ppv_post: 'Publicaciones', ppv_dm: 'Mensajes con contenido', collection: 'Packs', tip: 'Propinas', tip_menu: 'Propinas', custom_request: 'Encargos',
};

export function fansInsights(entries: FansEntry[], subscriptions: FansSubscription[], period: InsightPeriod, now = new Date()) {
    const income = entries.filter(isCreatorIncome);
    const firstBuys = new Map<string, Date>();
    for (const entry of income) {
        const first = entry.payerUserId ? firstBuys.get(entry.payerUserId) : undefined;
        if (entry.payerUserId && (!first || entry.createdAt < first)) firstBuys.set(entry.payerUserId, entry.createdAt);
    }
    return buildInsights({
        period, now, timezone: normalizeTimezone(null),
        totalsOf: (range) => {
            const rows = income.filter((entry) => inInsightRange(entry.createdAt, range));
            const earned = rows.reduce((sum, entry) => sum + entry.netAmount, 0);
            return {
                earned,
                sales: rows.length,
                averageSale: rows.length ? Math.round(earned / rows.length) : 0,
                newSubscribers: subscriptions.filter((row) => inInsightRange(row.startedAt, range)).length,
                /** Se les venció en el período y no han vuelto. */
                lostSubscribers: subscriptions.filter((row) => row.expiresAt <= now && inInsightRange(row.expiresAt, range)).length,
                newBuyers: [...firstBuys.values()].filter((at) => inInsightRange(at, range)).length,
            };
        },
        listsOf: (range) => ({
            kinds: insightRanking(income.filter((entry) => inInsightRange(entry.createdAt, range)), (entry) => KINDS[entry.entryType] ?? 'Otros', (entry) => ({ label: KINDS[entry.entryType] ?? 'Otros', count: 1, amount: entry.netAmount })),
        }),
    });
}

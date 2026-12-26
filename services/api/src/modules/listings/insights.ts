/** Cómo van los avisos de un negocio en Autos y Propiedades: visitas, interesados y guardados del período. */
import { and, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { buildInsights, inInsightRange, insightRanges, insightRanking, normalizeTimezone, type InsightPeriod, type InsightRange } from '@simple/utils';
import { db } from '../../db/index.js';
import { follows, listings, messageThreads, savedListings } from '../../db/schema.js';
import { dailyViewsOf, viewsWithin } from '../platform/item-views.js';

export type ListingScope = { vertical: 'autos' | 'propiedades'; userId: string; accountId: string | null; isPersonal: boolean };

/** Los avisos de la cuenta; los antiguos sin cuenta son de la cuenta personal de quien los subió. */
const ownListings = ({ vertical, userId, accountId, isPersonal }: ListingScope) => and(
    eq(listings.vertical, vertical),
    accountId
        ? or(eq(listings.accountId, accountId), isPersonal ? and(isNull(listings.accountId), eq(listings.ownerId, userId)) : undefined)
        : and(isNull(listings.accountId), eq(listings.ownerId, userId)),
);

export async function listingInsights(scope: ListingScope, period: InsightPeriod, now = new Date()) {
    const timezone = normalizeTimezone(null);
    const { current, previous } = insightRanges(period, now, timezone);
    const items = await db.select({ id: listings.id, title: listings.title, status: listings.status }).from(listings).where(ownListings(scope));
    const ids = items.map((item) => item.id);
    const within = (column: typeof messageThreads.createdAt | typeof savedListings.savedAt | typeof follows.followedAt) => and(gte(column, previous.start), lt(column, current.end));
    const [views, contacts, saved, followers] = await Promise.all([
        dailyViewsOf(scope.vertical, ids, previous.start),
        ids.length ? db.select({ itemId: sql<string>`${messageThreads.listingId}`, at: messageThreads.createdAt }).from(messageThreads).where(and(inArray(messageThreads.listingId, ids), within(messageThreads.createdAt))) : [],
        ids.length ? db.select({ itemId: savedListings.listingId, at: savedListings.savedAt }).from(savedListings).where(and(inArray(savedListings.listingId, ids), within(savedListings.savedAt))) : [],
        // Se sigue a la persona, no a la cuenta: solo cuenta en la personal.
        scope.isPersonal ? db.select({ at: follows.followedAt }).from(follows).where(and(eq(follows.followeeId, scope.userId), eq(follows.vertical, scope.vertical), within(follows.followedAt))) : [],
    ]);
    const count = (rows: Array<{ at: Date }>, range: InsightRange) => rows.filter((row) => inInsightRange(row.at, range)).length;
    const titles = new Map(items.map((item) => [item.id, item.title]));
    const ranking = (rows: Array<{ itemId: string; at: Date; views?: number }>, range: InsightRange) => insightRanking(
        rows.filter((row) => inInsightRange(row.at, range)), (row) => row.itemId, (row) => ({ label: titles.get(row.itemId) ?? 'Aviso', count: row.views ?? 1, amount: 0 }),
    );
    return {
        active: items.filter((item) => item.status === 'active').length,
        ...buildInsights({
            period, now, timezone,
            totalsOf: (range) => {
                const [visits, people] = [viewsWithin(views, range), count(contacts, range)];
                return {
                    visits,
                    contacts: people,
                    saved: count(saved, range),
                    followers: count(followers, range),
                    /** De cada 100 visitas, cuántas escriben. */
                    contactRate: visits ? Math.round((people / visits) * 100) : 0,
                };
            },
            listsOf: (range) => ({ visited: ranking(views, range), contacted: ranking(contacts, range), saved: ranking(saved, range) }),
        }),
    };
}

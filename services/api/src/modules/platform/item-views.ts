/** Visitas a los avisos de Autos y Propiedades y a los productos de Tiendas. Se cuentan desde la pantalla, no al pedir los datos: así no suman los robots ni las cargas del servidor. */
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { dateKey, dayStart, inInsightRange, type InsightRange } from '@simple/utils';
import { db } from '../../db/index.js';
import { accountUsers, itemViewsDaily, listings, messageThreads, savedListings, tiendaProducts, tiendaStores } from '../../db/schema.js';

export const ITEM_VIEW_APPS = ['autos', 'propiedades', 'tiendas'] as const;
export type ItemViewApp = (typeof ITEM_VIEW_APPS)[number];
export const itemViewSchema = z.object({ app: z.enum(ITEM_VIEW_APPS), itemId: z.string().uuid() }).strict();

type Owner = { userId: string | null; accountId: string | null };

/** De quién es, solo si está publicado. */
async function ownerOf({ app, itemId }: z.infer<typeof itemViewSchema>): Promise<Owner | null> {
    if (app === 'tiendas') {
        const [row] = await db.select({ accountId: tiendaStores.accountId }).from(tiendaProducts)
            .innerJoin(tiendaStores, eq(tiendaStores.id, tiendaProducts.storeId))
            .where(and(eq(tiendaProducts.id, itemId), eq(tiendaProducts.status, 'active'), eq(tiendaStores.isPublished, true))).limit(1);
        return row ? { userId: null, accountId: row.accountId } : null;
    }
    const [row] = await db.select({ userId: listings.ownerId, accountId: listings.accountId }).from(listings)
        .where(and(eq(listings.id, itemId), eq(listings.vertical, app), eq(listings.status, 'active'))).limit(1);
    return row ?? null;
}

/** Suma una visita. Quien publica no cuenta al mirar lo suyo. */
export async function recordItemView(view: z.infer<typeof itemViewSchema>, viewerId: string | null, now = new Date()): Promise<boolean> {
    const owner = await ownerOf(view);
    if (!owner) return false;
    if (viewerId) {
        if (owner.userId === viewerId) return false;
        if (owner.accountId) {
            const [member] = await db.select({ userId: accountUsers.userId }).from(accountUsers)
                .where(and(eq(accountUsers.accountId, owner.accountId), eq(accountUsers.userId, viewerId))).limit(1);
            if (member) return false;
        }
    }
    await db.insert(itemViewsDaily).values({ app: view.app, itemId: view.itemId, day: dateKey(now), views: 1 })
        .onConflictDoUpdate({ target: [itemViewsDaily.app, itemViewsDaily.itemId, itemViewsDaily.day], set: { views: sql`${itemViewsDaily.views} + 1` } });
    if (view.app === 'tiendas') await db.update(tiendaProducts).set({ viewsCount: sql`${tiendaProducts.viewsCount} + 1` }).where(eq(tiendaProducts.id, view.itemId));
    return true;
}

export type DailyViews = { itemId: string; at: Date; views: number };

/** Visitas día a día de estos avisos o productos, desde una fecha. */
export async function dailyViewsOf(app: ItemViewApp, itemIds: string[], since: Date): Promise<DailyViews[]> {
    if (itemIds.length === 0) return [];
    const rows = await db.select().from(itemViewsDaily).where(and(eq(itemViewsDaily.app, app), inArray(itemViewsDaily.itemId, itemIds), gte(itemViewsDaily.day, dateKey(since))));
    return rows.map((row) => ({ itemId: row.itemId, at: dayStart(row.day), views: row.views }));
}

export const viewsWithin = (rows: Array<{ at: Date; views: number }>, range: InsightRange) => rows.reduce((sum, row) => (inInsightRange(row.at, range) ? sum + row.views : sum), 0);

export type ListingCounts = { id: string; views: number; favs: number; leads: number };

/** Visitas y guardados desde siempre, puestos en cada aviso. Los interesados solo los ve quien publica. */
export async function withListingCounts<T extends ListingCounts>(items: T[], { contacts = false } = {}): Promise<T[]> {
    const ids = items.map((item) => item.id);
    if (ids.length === 0) return items;
    const [views, saved, threads] = await Promise.all([
        db.select({ id: itemViewsDaily.itemId, total: sql<number>`sum(${itemViewsDaily.views})::int` }).from(itemViewsDaily)
            .where(and(inArray(itemViewsDaily.app, ['autos', 'propiedades']), inArray(itemViewsDaily.itemId, ids))).groupBy(itemViewsDaily.itemId),
        db.select({ id: savedListings.listingId, total: sql<number>`count(*)::int` }).from(savedListings).where(inArray(savedListings.listingId, ids)).groupBy(savedListings.listingId),
        contacts ? db.select({ id: sql<string>`${messageThreads.listingId}`, total: sql<number>`count(*)::int` }).from(messageThreads).where(inArray(messageThreads.listingId, ids)).groupBy(messageThreads.listingId) : [],
    ]);
    const [viewsOf, savedOf, contactsOf] = [views, saved, threads].map((rows) => new Map(rows.map((row) => [row.id, row.total])));
    return items.map((item) => ({ ...item, views: viewsOf!.get(item.id) ?? 0, favs: savedOf!.get(item.id) ?? 0, leads: contactsOf!.get(item.id) ?? 0 }));
}

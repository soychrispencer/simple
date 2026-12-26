/**
 * Visitas y estadísticas de Autos, Tiendas y Tickets contra la base local.
 * Se ejecuta solo a pedido: SIMPLE_INSIGHTS_TEST_DATABASE_URL=postgres://… npx vitest run insights.db
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

const url = vi.hoisted(() => {
    const value = process.env.SIMPLE_INSIGHTS_TEST_DATABASE_URL;
    if (value) process.env.DATABASE_URL = value;
    return value;
});

describe.skipIf(!url)('estadísticas por negocio (Postgres)', () => {
    const tag = randomUUID().slice(0, 8);
    const now = new Date('2026-05-10T15:00:00Z');
    const [owner, other, visitor] = [randomUUID(), randomUUID(), randomUUID()];
    const [account, otherAccount, car, store, product] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    let db: typeof import('../../db/index.js')['db'];
    let t: typeof import('../../db/schema/index.js');
    let views: typeof import('./item-views.js');

    beforeAll(async () => {
        if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url!)) throw new Error('Solo se permite la base local.');
        ({ db } = await import('../../db/index.js'));
        t = await import('../../db/schema/index.js');
        views = await import('./item-views.js');
        await db.insert(t.users).values([owner, other, visitor].map((id, index) => ({ id, email: `cifras-${index}-${tag}@prueba.test`, name: `Cifras ${index}` })));
        await db.insert(t.accounts).values([{ id: account, name: `A ${tag}`, ownerUserId: owner }, { id: otherAccount, name: `B ${tag}`, ownerUserId: other }]);
        await db.insert(t.listings).values({ id: car, ownerId: owner, accountId: account, vertical: 'autos', section: 'sale', title: 'Auto de prueba', hrefSlug: tag, rawData: {}, status: 'active' } as any);
        await db.insert(t.tiendaStores).values({ id: store, accountId: account, slug: `cifras-${tag}`, displayName: 'Tienda', isPublished: true } as any);
        await db.insert(t.tiendaProducts).values({ id: product, storeId: store, accountId: account, slug: `cifras-${tag}`, title: 'Taza', priceClp: 10_000, stock: 5, status: 'active' } as any);
        const order = (paidAt: string, over: Record<string, unknown> = {}) => ({ id: randomUUID(), orderNumber: randomUUID().slice(0, 12), storeId: store, accountId: account, buyerUserId: visitor, buyerEmail: 'c@prueba.test', buyerName: 'C', status: 'paid', paymentMethod: 'mercadopago', deliveryMethod: 'pickup', subtotalClp: 10_000, totalClp: 10_000, paidAt: new Date(paidAt), ...over });
        const orders = [order('2026-05-05T15:00:00Z'), order('2026-05-06T15:00:00Z', { status: 'cancelled' }), order('2026-05-07T15:00:00Z', { paymentStatus: 'refunded' }), order('2026-04-05T15:00:00Z', { totalClp: 4_000 }), order('2026-04-20T15:00:00Z')];
        await db.insert(t.tiendaOrders).values(orders as any);
        await db.insert(t.tiendaOrderItems).values(orders.map((row) => ({ orderId: row.id, productId: product, titleSnapshot: 'Taza', unitPriceClp: 5_000, quantity: 2, lineTotalClp: 10_000 })) as any);
    });

    afterAll(async () => {
        await db.delete(t.itemViewsDaily).where(inArray(t.itemViewsDaily.itemId, [car, product]));
        await db.delete(t.tiendaOrders).where(eq(t.tiendaOrders.storeId, store));
        await db.delete(t.tiendaStores).where(eq(t.tiendaStores.id, store));
        await db.delete(t.listings).where(eq(t.listings.id, car));
        await db.delete(t.accounts).where(inArray(t.accounts.id, [account, otherAccount]));
        await db.delete(t.users).where(inArray(t.users.id, [owner, other, visitor]));
    });

    it('cuenta a quien mira, no a quien publica, ni lo que no existe', async () => {
        const view = { app: 'autos' as const, itemId: car };
        expect(await views.recordItemView(view, null, now)).toBe(true);
        expect(await views.recordItemView(view, visitor, now)).toBe(true);
        expect(await views.recordItemView(view, owner, now)).toBe(false);
        expect(await views.recordItemView({ ...view, app: 'propiedades' }, null, now)).toBe(false);
        expect(await views.recordItemView({ app: 'tiendas', itemId: product }, null, now)).toBe(true);
        expect(await views.withListingCounts([{ id: car, views: 0, favs: 0, leads: 0 }])).toMatchObject([{ views: 2, favs: 0, leads: 0 }]);
    });

    it('cada cuenta ve solo sus avisos', async () => {
        const { listingInsights } = await import('../listings/insights.js');
        const scope = { vertical: 'autos' as const, userId: owner, accountId: account, isPersonal: false };
        const mine = await listingInsights(scope, 'month', now);
        expect(mine).toMatchObject({ active: 1, totals: { visits: 2, contacts: 0 }, lists: { visited: [{ label: 'Auto de prueba', count: 2 }] } });
        for (const foreign of [{ ...scope, userId: other, accountId: otherAccount }, { ...scope, userId: other, accountId: otherAccount, isPersonal: true }, { ...scope, accountId: null }]) {
            expect(await listingInsights(foreign, 'month', now)).toMatchObject({ active: 0, totals: { visits: 0 } });
        }
    });

    it('la tienda suma lo pagado y compara hasta el mismo día', async () => {
        const { tiendaInsights } = await import('../tiendas/insights.js');
        const mine = await tiendaInsights(store, 'month', now);
        expect(mine.totals).toMatchObject({ revenue: 10_000, orders: 1, units: 2, averageOrder: 10_000, visits: 1 });
        expect(mine.previous).toMatchObject({ revenue: 4_000, orders: 1, newBuyers: 1 });
        expect((await tiendaInsights(randomUUID(), 'year', now)).totals).toMatchObject({ revenue: 0, orders: 0, visits: 0 });
    });

    it('un organizador no ve los eventos de otro', async () => {
        const { ticketInsights } = await import('../tickets/insights.js');
        const e = await import('../../db/schema/tickets.js');
        const [foreign] = await db.select({ id: e.ticketEvents.id, accountId: e.ticketEvents.accountId }).from(e.ticketEvents).limit(1);
        expect((await ticketInsights(otherAccount, 'year', null, now)).totals).toMatchObject({ received: 0, tickets: 0, visits: 0 });
        if (foreign) await expect(ticketInsights(otherAccount, 'year', foreign.id, now)).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
    });
});

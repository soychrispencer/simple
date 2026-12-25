/**
 * Fases 18 y 19 — estaciones, tiempos, precios por horario, porciones y combos,
 * contra PostgreSQL real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const ALWAYS = { days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '00:00' };

describe.skipIf(!databaseUrl)('SimpleResto servicio y carta flexible (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let table: any;
    let bar: any;
    let drinks: any;
    let burger: any;
    let beer: any;

    const send = (method: string, url: string, user: RestoTestUser | null, body?: unknown) => harness.request(method, url, user, body, { 'idempotency-key': randomUUID() });
    const data = async (res: Response | Promise<Response>) => {
        const body = await (await res).json() as any;
        if (!body.ok) throw new Error(JSON.stringify(body.error));
        return body.data;
    };
    const at = (path: string) => `/locations/${location.id}${path}`;
    const owns = (method: string, path: string, body?: unknown) => data(send(method, at(path), owner, body));
    const orders = () => owns('GET', '/orders');
    const sell = (items: unknown[], extra: Record<string, unknown> = {}) => send('POST', at('/orders'), staff, { channel: 'counter', items, ...extra });
    const guest = (items: unknown[], extra: Record<string, unknown> = {}) => send('POST', `/public/tables/${table.publicToken}/orders`, null, { items, ...extra });

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = await data(send('POST', '/locations', owner, { name: 'Bar Prueba', businessType: 'bar', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }));
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify({
            flags: { catalog: true, ordering: true, settlement: true, pos: true, kitchen: true },
            capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: true },
        })}::jsonb WHERE id = ${location.id}`;
        [table] = await owns('POST', '/tables/batch', { prefix: 'Mesa', from: 1, count: 1 });
        [bar] = await owns('POST', '/stations', { name: 'Barra' });
        const category = await owns('POST', '/categories', { name: 'Tragos' });
        drinks = await owns('PATCH', `/categories/${category.id}`, { expectedVersion: category.version, stationId: bar.id });
        burger = await owns('POST', '/products', { name: 'Hamburguesa', amountMinor: 8000, publish: true });
        beer = await owns('POST', '/products', { name: 'Schop', amountMinor: 4000, categoryId: category.id, publish: true });
    }, 60_000);
    afterAll(async () => { await harness?.close(); });

    it('cada estación marca lo suyo y el pedido queda listo cuando terminan las dos', async () => {
        const order = await data(sell([{ productId: burger.id, quantity: 1 }, { productId: beer.id, quantity: 2 }]));
        expect(order.items.map((item: any) => item.prep)).toEqual([{ main: 'new' }, { [bar.id]: 'new' }]);
        const prep = (body: unknown, user = staff) => send('POST', at(`/orders/${order.id}/prep`), user, body);
        expect((await data(prep({ station: bar.id, step: 'ready' }))).status).toBe('preparing');
        const done = await data(prep({ station: 'main', step: 'ready' }));
        expect(done.status).toBe('ready');
        expect(done.readyAt).not.toBeNull();
        const undone = await data(prep({ step: 'undo', itemIds: [order.items[0].id] }));
        expect([undone.status, undone.items[1].prep[bar.id]]).toEqual(['preparing', 'done']);
        expect((await prep({ step: 'ready' }, outsider)).status).toBe(404);
    });

    it('dos estaciones pueden marcar al mismo tiempo', async () => {
        const order = await data(sell([{ productId: burger.id, quantity: 1 }, { productId: beer.id, quantity: 1 }]));
        await Promise.all(['main', bar.id].map((station) => data(send('POST', at(`/orders/${order.id}/prep`), staff, { station, step: 'ready' }))));
        expect((await orders()).find((item: any) => item.id === order.id).status).toBe('ready');
    });

    it('los tiempos esperan a que los marchen y no cuentan como pedido nuevo', async () => {
        const first = await data(sell([{ productId: beer.id, quantity: 1 }, { productId: burger.id, quantity: 1 }], { channel: 'table', tableId: table.id, courses: [1, 2] }));
        expect([first.course, first.held, first.itemCount]).toEqual([1, false, 1]);
        const second = (await orders()).find((item: any) => item.table?.id === table.id && item.course === 2);
        expect(second.held).toBe(true);
        expect((await send('POST', at(`/orders/${second.id}/prep`), staff, { step: 'start' })).status).toBe(409);
        await data(send('POST', at(`/orders/${first.id}/serve`), staff, { expectedVersion: first.version }));
        expect((await owns('GET', '/tables'))[0].state).toBe('occupied');
        const fired = await data(send('POST', at(`/orders/${second.id}/fire`), staff, {}));
        expect([fired.held, fired.status, Boolean(fired.firedAt)]).toEqual([false, 'received', true]);
        expect((await owns('GET', '/tables'))[0].state).toBe('new_order');
        expect((await sell([{ productId: beer.id, quantity: 1 }], { courses: [2] })).status).toBe(400);
        await data(send('POST', at(`/tables/${table.id}/close`), owner, { allowUnpaid: true }));
    });

    it('cobra el precio del horario y avisa si el cliente vio uno menor', async () => {
        const [rule] = await owns('POST', '/price-rules', { name: 'Happy hour', kind: 'percent', value: 50, categoryIds: [drinks.id], schedule: ALWAYS });
        expect(rule.live).toBe(true);
        const menu = await data(send('GET', `/public/tables/${table.publicToken}`, null));
        const shown = menu.menu.categories.flatMap((category: any) => category.products).find((product: any) => product.id === beer.id);
        expect([shown.price.amountMinor, shown.price.regularMinor, shown.promo]).toEqual([2000, 4000, 'Happy hour']);
        expect((await data(guest([{ productId: beer.id, quantity: 2 }], { expectedSubtotalMinor: 4000 }))).totalMinor).toBe(4000);

        await owns('PUT', `/price-rules/${rule.id}`, { ...rule, active: false });
        const late = await guest([{ productId: beer.id, quantity: 2 }], { expectedSubtotalMinor: 4000 });
        expect(late.status).toBe(409);
        expect((await late.json() as any).error.details).toMatchObject({ reason: 'price_changed', subtotalMinor: 8000 });
        expect((await send('DELETE', at(`/price-rules/${rule.id}`), staff)).status).toBe(403);
        expect(await owns('DELETE', `/price-rules/${rule.id}`)).toEqual([]);
    });

    it('fuera de su horario la categoría no se ofrece al cliente, pero el equipo sí puede venderla', async () => {
        const today = new Date(new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Santiago' }).format(new Date())).getUTCDay() || 7;
        const schedule = { days: [((today + 2) % 7) + 1], from: '08:00', to: '11:00' };
        const updated = await owns('PATCH', `/categories/${drinks.id}`, { expectedVersion: drinks.version, schedule });
        const menu = await data(send('GET', `/public/tables/${table.publicToken}`, null));
        expect(menu.menu.categories.flatMap((category: any) => category.products).map((product: any) => product.name)).toEqual(['Hamburguesa']);
        expect((await guest([{ productId: beer.id, quantity: 1 }])).status).toBe(409);
        expect((await sell([{ productId: beer.id, quantity: 1 }])).status).toBe(201);
        drinks = await owns('PATCH', `/categories/${drinks.id}`, { expectedVersion: updated.version, schedule: null });
    });

    it('las porciones se descuentan, agotan el producto y vuelven si se anula antes de prepararlo', async () => {
        await owns('PUT', `/products/${burger.id}/availability`, { available: true, remaining: 2 });
        expect((await sell([{ productId: burger.id, quantity: 3 }])).status).toBe(409);
        // Dos ventas a la vez por la última porción: solo entra una.
        await data(sell([{ productId: burger.id, quantity: 1 }]));
        const race = await Promise.all([sell([{ productId: burger.id, quantity: 1 }]), sell([{ productId: burger.id, quantity: 1 }])]);
        expect(race.map((res) => res.status).sort()).toEqual([201, 409]);
        const find = async () => (await owns('GET', '/catalog')).products.find((product: any) => product.id === burger.id);
        expect(await find()).toMatchObject({ remaining: 0, available: false });
        const last = (await data(race.find((res) => res.status === 201)!)) as any;
        await data(send('POST', at(`/orders/${last.id}/cancel`), owner, { expectedVersion: last.version, reason: null }));
        expect(await find()).toMatchObject({ remaining: 1, available: true });
        await owns('PUT', `/products/${burger.id}/availability`, { available: true });
        expect((await find()).remaining).toBeNull();
    });

    it('un combo usa la estación y el stock del producto que lleva dentro', async () => {
        const combo = await owns('POST', '/products', { name: 'Combo', amountMinor: 10_000, publish: true });
        const option = { name: 'Schop', priceDeltaMinor: 500, productId: beer.id };
        const saved = await owns('PUT', `/products/${combo.id}/modifiers`, { expectedVersion: combo.version, groups: [{ name: 'Bebida', minSelect: 1, maxSelect: 1, options: [option] }] });
        const optionIds = [saved.modifierGroups[0].options[0].id];
        const order = await data(sell([{ productId: combo.id, quantity: 1, optionIds }]));
        expect([order.totalMinor, order.items[0].prep]).toEqual([10_500, { main: 'new', [bar.id]: 'new' }]);
        await owns('PUT', `/products/${beer.id}/availability`, { available: false });
        expect((await sell([{ productId: combo.id, quantity: 1, optionIds }])).status).toBe(400);
        await owns('PUT', `/products/${beer.id}/availability`, { available: true });
        const alien = await data(send('POST', '/locations', outsider, { name: 'Ajeno', businessType: 'bar', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }));
        expect(alien.id).not.toBe(location.id);
        const loop = await send('PUT', at(`/products/${combo.id}/modifiers`), owner, { expectedVersion: saved.version, groups: [{ name: 'X', options: [{ name: 'Sí mismo', productId: combo.id }] }] });
        expect(loop.status).toBe(400);
    });

    it('borrar la estación devuelve sus categorías a la cocina', async () => {
        expect((await send('DELETE', at(`/stations/${bar.id}`), staff)).status).toBe(403);
        expect(await owns('DELETE', `/stations/${bar.id}`)).toEqual([]);
        expect((await owns('GET', '/catalog')).categories[0].stationId).toBeNull();
    });
});

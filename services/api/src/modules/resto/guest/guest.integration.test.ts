/**
 * Fase 10 — pagar desde la mesa, retiro, llamados, alérgenos, idiomas y sugerencias,
 * contra PostgreSQL real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { noticeFor } from './devices.js';
import { clearSuggestionCache } from './suggestions.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto teléfono del cliente (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let coffee: any;
    let cake: any;
    let tables: any[];
    const approved = new Map<string, any>();
    let ip = 0;

    const base = () => `/locations/${location.id}`;
    const call = async (method: string, url: string, user: RestoTestUser | null, body?: unknown) => {
        ip += 1;
        const res = await harness.request(method, url, user, body, { 'idempotency-key': randomUUID(), 'x-forwarded-for': `10.2.${Math.floor(ip / 250)}.${ip % 250}` });
        return { status: res.status, ...(await res.json() as any) };
    };
    const ok = async (method: string, url: string, user: RestoTestUser | null, body?: unknown) => {
        const res = await call(method, url, user, body);
        if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(res.error)}`);
        return res.data;
    };
    const setSettings = (patch: Record<string, unknown>) => harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(patch)}::jsonb WHERE id = ${location.id}`;
    const order = (table: any, items: Array<[any, number]>) => ok('POST', `/public/tables/${table.publicToken}/orders`, null, { items: items.map(([product, quantity]) => ({ productId: product.id, quantity })) });
    const bill = (token: string, guest?: string) => ok('GET', `/public/orders/${token}/bill${guest ? `?guest=${guest}` : ''}`, null);
    const payLink = (token: string, guestKey: string, body: Record<string, unknown> = {}) => call('POST', `/public/orders/${token}/payment-link`, null, { guestKey, ...body });
    /** El pago que se aprueba en Mercado Pago por el enlace que recibió el cliente. */
    const approve = (checkoutUrl: string, amount: number) => {
        const ref = checkoutUrl.split('/').pop() as string;
        const id = String(Math.floor(Math.random() * 1e12));
        approved.set(id, { id, status: 'approved', external_reference: ref, transaction_amount: amount, currency_id: 'CLP' });
        return ref;
    };
    const guest = () => randomUUID();

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, {
            mercadoPago: {
                createCheckoutPreference: vi.fn(async (input: any) => ({ id: `pref-${input.externalReference}`, initPoint: `https://mp.test/${input.externalReference}`, sandboxInitPoint: null })),
                expireCheckoutPreference: vi.fn(async () => {}),
                getPaymentById: vi.fn(async (id: string) => approved.get(id)),
                searchPaymentsByExternalReference: vi.fn(async (ref: string) => [...approved.values()].filter((item) => item.external_reference === ref)),
                refreshToken: vi.fn(async () => null),
            } as any,
        });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = await ok('POST', '/locations', owner, { name: 'Café Cliente', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' });
        await setSettings({ flags: { catalog: true, ordering: true, settlement: true, public_menu: true }, publicMenu: true, capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false } });
        coffee = await ok('POST', `${base()}/products`, owner, { name: 'Café', amountMinor: 1500, publish: true, diets: ['vegan'], allergens: [] });
        cake = await ok('POST', `${base()}/products`, owner, { name: 'Torta', amountMinor: 4000, publish: true });
        tables = await ok('POST', `${base()}/tables/batch`, owner, { prefix: 'Mesa', from: 1, count: 12 });
        await harness.client`INSERT INTO resto_mercadopago_accounts (account_id, mp_access_token) VALUES (${owner.accountId}, 'token-prueba')`;
    }, 30_000);
    afterAll(async () => harness?.close());

    it('la cuenta suma todo lo de la mesa y cada uno paga su parte, con propina', async () => {
        const first = await order(tables[0], [[coffee, 2]]);
        const second = await order(tables[0], [[cake, 1]]);
        const view = await bill(first.trackingToken);
        expect(view).toMatchObject({ tableName: 'Mesa 1', totalMinor: 7000, dueMinor: 7000, reservedMinor: 0, canPayOnline: true, tipSuggestionPercent: 10 });
        const lines = view.orders.flatMap((row: any) => row.items);
        expect(lines).toHaveLength(2);

        const [ana, leo] = [guest(), guest()];
        const cakeLine = lines.find((item: any) => item.name === 'Torta');
        const coffeeLine = lines.find((item: any) => item.name === 'Café');
        const hers = await payLink(first.trackingToken, ana, { split: { kind: 'items', items: [{ itemId: cakeLine.id, quantity: 1 }] }, tipMinor: 400, expectedAmountMinor: 4000 });
        expect(hers).toMatchObject({ status: 201, data: { amountMinor: 4400 } });
        // Leo ya no ve disponible lo que Ana está pagando, ni puede pagarlo de nuevo.
        expect(await bill(second.trackingToken, leo)).toMatchObject({ dueMinor: 3000, reservedMinor: 4000 });
        expect(await bill(second.trackingToken, ana)).toMatchObject({ dueMinor: 7000, reservedMinor: 0 });
        expect((await payLink(second.trackingToken, leo, { split: { kind: 'items', items: [{ itemId: cakeLine.id, quantity: 1 }] } })).status).toBe(409);
        const his = await payLink(second.trackingToken, leo, { split: { kind: 'items', items: [{ itemId: coffeeLine.id, quantity: 2 }] } });
        expect(his.data.amountMinor).toBe(3000);
        expect((await payLink(second.trackingToken, guest())).error.details.reason).toBe('reserved');

        // Paga Ana: el enlace de Leo sigue vigente.
        approve(hers.data.checkoutUrl, 4400);
        await ok('POST', `/public/orders/${first.trackingToken}/payment-sync`, null);
        expect(await bill(first.trackingToken, leo)).toMatchObject({ paidMinor: 4000, dueMinor: 3000 });
        approve(his.data.checkoutUrl, 3000);
        await ok('POST', `/public/orders/${second.trackingToken}/payment-sync`, null);
        expect(await bill(first.trackingToken)).toMatchObject({ paidMinor: 7000, dueMinor: 0 });
        const rows = await harness.client`SELECT status, needs_review, tip_minor FROM resto_payments ORDER BY created_at`;
        expect(rows.map((row) => [row.status, row.needs_review, row.tip_minor])).toEqual([['captured', false, 400], ['captured', false, 0]]);
        expect((await payLink(first.trackingToken, ana)).error.details.reason).toBe('already_paid');
    });

    it('cambiar de idea reemplaza el enlace propio y dos personas a la vez no pagan lo mismo', async () => {
        const placed = await order(tables[1], [[cake, 2]]);
        const ana = guest();
        const half = await payLink(placed.trackingToken, ana, { split: { kind: 'people', parts: 2 } });
        expect(half.data.amountMinor).toBe(4000);
        const full = await payLink(placed.trackingToken, ana);
        expect(full.data.amountMinor).toBe(8000);
        const pending = await harness.client`SELECT count(*)::int AS n FROM resto_payments WHERE table_name = 'Mesa 2' AND status = 'pending'`;
        expect(pending[0].n).toBe(1);

        const other = await order(tables[2], [[cake, 1]]);
        const race = await Promise.all([payLink(other.trackingToken, guest()), payLink(other.trackingToken, guest())]);
        expect(race.map((res) => res.status).sort()).toEqual([201, 409]);
        // Un monto que ya no corresponde no se cobra.
        expect((await payLink(placed.trackingToken, ana, { expectedAmountMinor: 1 })).error.details.reason).toBe('amount_changed');
    });

    it('sin Mercado Pago o con el pago apagado no se ofrece pagar, y un token ajeno no abre cuentas', async () => {
        const placed = await order(tables[3], [[coffee, 1]]);
        await setSettings({ guestPayments: false });
        expect((await bill(placed.trackingToken)).canPayOnline).toBe(false);
        expect((await payLink(placed.trackingToken, guest())).status).toBe(412);
        await setSettings({ guestPayments: true });
        expect((await call('GET', '/public/orders/AAAAAAAAAAAAAAAAAAAAAAAA/bill', null)).status).toBe(404);
    });

    it('la mesa llama una sola vez, el equipo lo ve y lo atiende', async () => {
        const url = `/public/tables/${tables[4].publicToken}/calls`;
        await Promise.all([ok('POST', url, null, { kind: 'waiter' }), ok('POST', url, null, { kind: 'waiter' })]);
        await ok('POST', url, null, { kind: 'bill' });
        const calls = await ok('GET', `${base()}/calls`, staff);
        expect(calls.map((item: any) => item.kind).sort()).toEqual(['bill', 'waiter']);
        expect((await call('POST', `${base()}/tables/${tables[4].id}/calls/attend`, outsider)).status).toBe(404);
        expect(await ok('POST', `${base()}/tables/${tables[4].id}/calls/attend`, staff)).toEqual([]);
        await ok('POST', url, null, { kind: 'waiter' });
        expect(await ok('GET', `${base()}/calls`, staff)).toHaveLength(1);
        await setSettings({ tableCalls: false });
        expect((await call('POST', url, null, { kind: 'waiter' })).status).toBe(404);
        await setSettings({ tableCalls: true });
    });

    it('pedido para retirar: ahora o en una hora que el local atiende', async () => {
        const url = `/public/menus/${location.slug}/pickup`;
        const body = { name: 'Ana', phone: '9 1234 5678', items: [{ productId: coffee.id, quantity: 1 }] };
        expect((await call('POST', `${url}/orders`, null, body)).status).toBe(404);
        const always = Array.from({ length: 7 }, (_, index) => ({ day: index + 1, opens: '00:00', closes: '00:00' }));
        await setSettings({ pickup: { enabled: true, prepMinutes: 20, scheduling: true }, openingHours: always });
        const slots = await ok('GET', `${url}/slots`, null);
        expect(slots.asap).toBe(true);
        expect(new Date(slots.slots[0]).getTime()).toBeGreaterThan(Date.now() + 19 * 60_000);

        const now = await ok('POST', `${url}/orders`, null, body);
        expect(now).toMatchObject({ channel: 'takeaway', scheduledFor: null, totalMinor: 1500, payment: { canPayOnline: true } });
        const later = await ok('POST', `${url}/orders`, null, { ...body, scheduledFor: slots.slots[4] });
        expect(later.scheduledFor).toBe(slots.slots[4]);
        const seen = (await ok('GET', `${base()}/orders`, staff)).find((item: any) => item.number === later.number);
        expect(seen).toMatchObject({ customerPhone: '+56912345678', scheduledFor: slots.slots[4] });
        expect((await call('POST', `${url}/orders`, null, { ...body, scheduledFor: new Date(Date.now() - 60_000).toISOString() })).error.details.reason).toBe('slot_unavailable');
        expect((await call('POST', `${url}/orders`, null, { ...body, phone: '123456' })).error.details.fieldErrors.phone).toBeTruthy();
        await ok('POST', `${url}/orders`, null, body);
        expect((await call('POST', `${url}/orders`, null, body)).status).toBe(409);

        // Pagado antes de retirarlo no lo cierra: falta entregarlo.
        const link = await payLink(now.trackingToken, guest());
        approve(link.data.checkoutUrl, 1500);
        expect(await ok('POST', `/public/orders/${now.trackingToken}/payment-sync`, null)).toMatchObject({ status: 'received', payment: { status: 'paid' } });
    });

    it('la carta informa alérgenos, dietas, idiomas activos y lo que suele pedirse junto', async () => {
        await ok('PATCH', `${base()}/products/${cake.id}`, owner, {
            expectedVersion: cake.version, allergens: ['milk', 'gluten', 'milk'],
            translations: { en: { name: 'Cake', description: 'Homemade', groups: {}, options: {} }, pt: { name: 'Bolo' } },
        });
        expect((await call('PATCH', `${base()}/products/${cake.id}`, owner, { expectedVersion: cake.version + 1, allergens: ['veneno'] })).status).toBe(400);
        await setSettings({ menuLanguages: ['en'] });
        for (let index = 0; index < 3; index += 1) await order(tables[6 + index], [[coffee, 1], [cake, 1]]);
        clearSuggestionCache();
        const menu = await ok('GET', `/public/menus/${location.slug}`, null);
        const byName = Object.fromEntries(menu.categories.flatMap((category: any) => category.products).map((product: any) => [product.name, product]));
        expect(byName.Torta).toMatchObject({ allergens: ['milk', 'gluten'], translations: { en: { name: 'Cake' } }, goesWith: [coffee.id] });
        expect(byName.Torta.translations.pt).toBeUndefined();
        expect(byName['Café']).toMatchObject({ allergens: [], diets: ['vegan'], goesWith: [cake.id] });
        expect(menu.location).toMatchObject({ languages: ['en'], pickup: true });
    });

    it('avisa al equipo lo que hace el cliente, no lo que hace el propio equipo', () => {
        const event = { type: 'order.placed', aggregateId: 'x', actor: { type: 'public' }, payload: { number: 7, channel: 'takeaway', itemCount: 1 } } as any;
        expect(noticeFor(event)).toMatchObject({ title: 'Pedido nuevo #7', body: 'Para llevar · 1 producto' });
        expect(noticeFor({ ...event, actor: { type: 'user', id: 'u' } })).toBeNull();
    });
});

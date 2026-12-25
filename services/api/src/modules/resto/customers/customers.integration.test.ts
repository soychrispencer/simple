/** Fase 13 — clientes, puntos, cupones, tarjetas de regalo, reservas y opiniones contra PostgreSQL real. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { restoLoyaltyHandler } from './loyalty.js';
import { peakCovers } from './reservations.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

it('cuenta a la gente que coincide, no a la del día', () => {
    const at = (time: string) => new Date(`2026-12-22T${time}:00Z`);
    const rows = [{ startsAt: at('13:00'), endsAt: at('14:30'), partySize: 4 }, { startsAt: at('14:30'), endsAt: at('16:00'), partySize: 6 }];
    expect(peakCovers(rows, at('13:30'), at('15:00'))).toBe(6);
    expect(peakCovers(rows, at('16:00'), at('17:30'))).toBe(0);
});

describe.skipIf(!databaseUrl)('SimpleResto clientes (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let product: any;
    let table: any;
    let ana: string;

    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser | null, body?: unknown, key: string = randomUUID()) =>
        harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': key });
    const pub = (method: string, url: string, body?: unknown, key: string = randomUUID()) => harness.request(method, `/public${url}`, null, body, { 'idempotency-key': key });
    const publish = async () => { for (let i = 0; i < 3; i += 1) await publishOutboxBatch(harness.db, [restoLoyaltyHandler], { batchSize: 200, onError: (_event, _handler, error) => { throw error; } }); };
    const points = async (id = ana) => (await json(await call('GET', `/customers/${id}`, owner))).data.points;
    const settings = (value: object) => harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(value)}::jsonb WHERE id = ${location.id}`;
    async function order(quantity = 1, extra: object = {}): Promise<any> {
        const res = await pub('POST', `/tables/${table.publicToken}/orders`, { items: [{ productId: product.id, quantity, optionIds: [] }], ...extra });
        expect(res.status).toBe(201);
        const [row] = await harness.client`SELECT * FROM resto_orders ORDER BY number DESC LIMIT 1`;
        return row;
    }
    const pay = (id: string, amountMinor: number, extra: object = {}) => call('POST', '/payments', owner, { orderIds: [id], method: 'card_manual', split: { kind: 'amount', amountMinor }, ...extra });

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Bistró', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        await settings({
            flags: { catalog: true, public_menu: true, ordering: true, settlement: true, customers: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false },
            loyalty: { enabled: true, kind: 'points', earnMinor: 1000, goal: 10, rewardMinor: 3000 },
        });
        product = (await json(await call('POST', '/products', owner, { name: 'Menú', amountMinor: 6000, publish: true }))).data;
        [table] = (await json(await call('POST', '/tables/batch', owner, { prefix: 'Mesa', from: 1, count: 2 }))).data;
        expect((await call('POST', '/shifts/open', owner, { openingFloatMinor: 0 })).status).toBe(201);
    }, 30_000);
    afterAll(async () => { await harness?.close(); });

    it('guarda clientes solo con permiso, uno por teléfono', async () => {
        const input = { name: 'Ana Rojas', phone: '9 8765 4321', email: '', consent: true, marketing: true };
        expect((await call('POST', '/customers', staff, { ...input, consent: false })).status).toBe(400);
        const created = await call('POST', '/customers', staff, input);
        expect(created.status).toBe(201);
        ana = (await json(created)).data.id;
        expect((await call('POST', '/customers', staff, { ...input, phone: '+56987654321' })).status).toBe(409);
        // El equipo busca, pero no lista ni exporta la base.
        expect((await call('GET', '/customers', staff)).status).toBe(403);
        expect((await json(await call('GET', '/customers?q=8765', staff))).data.items).toHaveLength(1);
        expect((await json(await call('GET', '/customers?q=%25%25%25', staff))).data.items).toHaveLength(0);
        expect((await call('GET', '/customers/export', staff)).status).toBe(403);
        expect(await (await call('GET', '/customers/export', owner)).text()).toContain('+56987654321');
        expect((await call('GET', `/customers/${ana}`, outsider)).status).toBe(404);
    });

    it('suma puntos al pagar, los quita al devolver y no los duplica', async () => {
        const placed = await order(2);
        expect((await call('PUT', `/orders/${placed.id}/customer`, staff, { customerId: ana })).status).toBe(200);
        const partial = await pay(placed.id, 5000);
        expect(partial.status).toBe(201);
        await publish();
        expect(await points()).toBe(0);
        const last = (await json(await pay(placed.id, 7000))).data;
        await publish(); await publish();
        expect(await points()).toBe(12);
        expect((await call('POST', `/payments/${last.id}/refund`, owner, { reason: 'Error' })).status).toBeLessThan(300);
        await publish();
        expect(await points()).toBe(0);
        await pay(placed.id, 7000);
        await publish();
        expect(await points()).toBe(12);
    });

    it('canjea el premio una vez y lo devuelve si el pedido se anula', async () => {
        const placed = await order(1);
        expect((await call('POST', `/orders/${placed.id}/reward`, staff, {})).status).toBe(412);
        await call('PUT', `/orders/${placed.id}/customer`, staff, { customerId: ana });
        const redeemed = await json(await call('POST', `/orders/${placed.id}/reward`, staff, {}));
        expect(redeemed.data).toMatchObject({ discountMinor: 3000, totalMinor: 3000, customerId: ana });
        expect(await points()).toBe(2);
        expect((await call('POST', `/orders/${placed.id}/reward`, staff, {})).status).toBe(409);
        expect((await call('PUT', `/orders/${placed.id}/customer`, staff, { customerId: null })).status).toBe(409);
        expect((await call('POST', `/orders/${placed.id}/cancel`, owner, { expectedVersion: redeemed.data.version, reason: 'Se fue' })).status).toBe(200);
        expect(await points()).toBe(12);
    });

    it('aplica cupones en el servidor y respeta sus límites', async () => {
        expect((await call('POST', '/coupons', staff, { code: 'HOLA', kind: 'percent', value: 10 })).status).toBe(403);
        expect((await call('POST', '/coupons', owner, { code: 'HOLA', kind: 'percent', value: 101 })).status).toBe(400);
        const coupon = await call('POST', '/coupons', owner, { code: 'hola10', kind: 'percent', value: 10, minSubtotalMinor: 6000, maxUses: 1 });
        expect(coupon.status).toBe(201);
        expect((await json(await pub('GET', `/tables/${table.publicToken}`))).data.menu.location.coupons).toBe(true);
        expect((await json(await pub('POST', `/menus/${location.slug}/coupons/check`, { code: 'HOLA10', subtotalMinor: 12000 }))).data.amountMinor).toBe(1200);
        expect((await pub('POST', `/menus/${location.slug}/coupons/check`, { code: 'HOLA10', subtotalMinor: 5000 })).status).toBe(400);
        const placed = await order(2, { couponCode: 'hola10' });
        expect(placed).toMatchObject({ subtotal_minor: 12000, discount_minor: 1200, total_minor: 10800, discount_reason: 'Cupón HOLA10' });
        const again = await pub('POST', `/tables/${table.publicToken}/orders`, { items: [{ productId: product.id, quantity: 1, optionIds: [] }], couponCode: 'HOLA10' });
        expect(again.status).toBe(400);
        // Anular el pedido libera el uso.
        await call('POST', `/orders/${placed.id}/cancel`, owner, { expectedVersion: placed.version, reason: 'Prueba' });
        const other = await order(1);
        expect((await json(await call('POST', `/orders/${other.id}/coupon`, staff, { code: 'HOLA10' }))).data).toMatchObject({ discountMinor: 600, totalMinor: 5400 });
        expect((await json(await call('GET', '/coupons', owner))).data[0]).toMatchObject({ usedCount: 1, discountedMinor: 600 });
    });

    it('la tarjeta de regalo no se gasta dos veces y recupera su saldo', async () => {
        const key = randomUUID();
        const input = { amountMinor: 10000, saleMethod: 'cash', recipientName: 'Leo' };
        const card = (await json(await call('POST', '/gift-cards', staff, input, key))).data;
        expect((await json(await call('POST', '/gift-cards', staff, input, key))).data.id).toBe(card.id);
        expect(card.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
        const [cash] = await harness.client`SELECT count(*)::int AS n, sum(amount_minor)::int AS total FROM resto_cash_movements`;
        expect(cash).toMatchObject({ n: 1, total: 10000 });
        const [first, second] = [await order(1), await order(1)];
        const both = await Promise.all([first, second].map((row) => pay(row.id, 6000, { method: 'gift_card', giftCardCode: card.code.toLowerCase() })));
        expect(both.map((res) => res.status).sort()).toEqual([201, 400]);
        const failed = await json(both.find((res) => res.status === 400)!);
        expect(failed.error.details).toMatchObject({ reason: 'balance', balanceMinor: 4000 });
        const paid = (await json(both.find((res) => res.status === 201)!)).data;
        await call('POST', `/payments/${paid.id}/refund`, owner, { reason: 'Error' });
        expect((await json(await pub('GET', `/gift-cards/${card.code}`))).data).toMatchObject({ balanceMinor: 10000, recipientName: 'Leo' });
        expect((await json(await call('GET', '/gift-cards', owner))).data.outstandingMinor).toBe(10000);
        expect((await call('POST', `/gift-cards/${card.id}/void`, staff)).status).toBe(403);
        expect((await call('POST', `/gift-cards/${card.id}/void`, owner)).status).toBe(200);
        expect((await pub('GET', `/gift-cards/${card.code}`)).status).toBe(404);
    });

    it('reserva sin pasar el cupo, ni con dos personas a la vez', async () => {
        const days = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, opens: '12:00', closes: '23:00' }));
        const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
        expect((await pub('GET', `/reservations/${location.slug}/info`)).status).toBe(404);
        await settings({ openingHours: days, reservations: { enabled: true, autoConfirm: true, maxCovers: 6, maxParty: 4, durationMinutes: 90, noticeMinutes: 60, daysAhead: 30, waitlist: true } });
        const slots = async (party: number) => (await json(await pub('GET', `/reservations/${location.slug}/slots?date=${date}&party=${party}`))).data as string[];
        const free = await slots(4);
        expect(free).toHaveLength(21);
        expect(await slots(5)).toHaveLength(0);
        const book = (phone: string, startsAt = free[4], key?: string) => pub('POST', `/reservations/${location.slug}/bookings`, { name: 'Leo Díaz', phone, partySize: 4, startsAt }, key);
        const both = await Promise.all([book('987650001'), book('987650002')]);
        expect(both.map((res) => res.status).sort()).toEqual([201, 409]);
        const booked = (await json(both.find((res) => res.status === 201)!)).data;
        expect(booked).toMatchObject({ status: 'confirmed', canCancel: true });
        expect(await slots(4)).toHaveLength(21 - 5);
        expect((await book('987650003', new Date(Date.parse(free[8]) + 60_000).toISOString())).status).toBe(409);
        const list = (await json(await call('GET', `/reservations?date=${date}`, staff))).data.bookings;
        expect(list).toHaveLength(1);
        // Sin consentimiento no nace una ficha.
        expect(list[0].customerId).toBeNull();
        // Una mesa no se reserva dos veces a la misma hora.
        expect((await call('PATCH', `/reservations/${list[0].id}`, staff, { tableId: table.id })).status).toBe(200);
        const manual = { kind: 'booking', name: 'Sofía', phone: '987650009', partySize: 2, startsAt: free[5], tableId: table.id };
        expect((await call('POST', '/reservations', staff, manual)).status).toBe(409);
        expect((await call('POST', '/reservations', staff, { ...manual, startsAt: free[7] })).status).toBe(201);
        expect((await json(await pub('POST', `/bookings/${booked.token}/cancel`))).data.status).toBe('cancelled');
        expect((await call('GET', `/reservations?date=${date}`, outsider)).status).toBe(404);
    });

    it('la lista de espera avisa y muestra cuántos van antes', async () => {
        await settings({ openingHours: null });
        const wait = (phone: string) => pub('POST', `/reservations/${location.slug}/waitlist`, { name: 'Grupo', phone, partySize: 3 });
        const first = (await json(await wait('987651001'))).data;
        const second = (await json(await wait('987651002'))).data;
        expect([first.ahead, second.ahead]).toEqual([0, 1]);
        expect((await wait('987651001')).status).toBe(409);
        const { waitlist } = (await json(await call('GET', '/reservations', staff))).data;
        expect((await call('POST', `/reservations/${waitlist[0].id}/notify`, staff)).status).toBe(200);
        expect((await json(await pub('GET', `/bookings/${first.token}`))).data.notified).toBe(true);
        expect((await call('POST', `/reservations/${waitlist[0].id}/status`, staff, { status: 'seated', tableId: table.id })).status).toBe(200);
        expect((await json(await pub('GET', `/bookings/${second.token}`))).data.ahead).toBe(0);
        expect((await call('POST', `/reservations/${waitlist[0].id}/status`, staff, { status: 'no_show' })).status).toBe(409);
    });

    it('el cliente se suma y opina desde su seguimiento, una vez', async () => {
        await settings({ feedback: { enabled: true, googleUrl: 'https://g.page/r/bistro/review' } });
        const placed = await order(1);
        const url = `/orders/${placed.tracking_token}`;
        expect((await pub('POST', `${url}/feedback`, { rating: 2 })).status).toBe(412);
        const joined = (await json(await pub('POST', `${url}/loyalty`, { name: 'Leo', phone: '987652001', consent: true }))).data;
        expect(joined.loyalty).toMatchObject({ joined: true, earns: 6 });
        expect(JSON.stringify(joined)).not.toContain('987652001');
        await harness.client`UPDATE resto_orders SET status = 'served' WHERE id = ${placed.id}`;
        // El enlace a Google es el mismo para una nota baja.
        const rated = (await json(await pub('POST', `${url}/feedback`, { rating: 2, comment: 'Frío' }))).data;
        expect(rated.feedback).toEqual({ rating: 2, googleUrl: 'https://g.page/r/bistro/review' });
        expect((await pub('POST', `${url}/feedback`, { rating: 5 })).status).toBe(409);
        expect((await call('GET', '/feedback', staff)).status).toBe(403);
        expect((await json(await call('GET', '/feedback', owner))).data).toMatchObject({ average: 2, count: 1, pending: 1 });
        expect((await call('POST', `/feedback/${placed.id}/review`, owner)).status).toBe(200);
        expect((await json(await call('GET', '/feedback', owner))).data.pending).toBe(0);
    });

    it('borra los datos personales sin tocar las ventas', async () => {
        await harness.client`UPDATE resto_orders SET customer_name = 'Ana', customer_phone = '+56987654321' WHERE customer_id = ${ana}`;
        const [before] = await harness.client`SELECT sum(total_minor)::int AS total FROM resto_orders`;
        expect((await call('DELETE', `/customers/${ana}`, staff)).status).toBe(403);
        await harness.client`UPDATE resto_orders SET status = 'closed' WHERE customer_id = ${ana} AND status <> 'cancelled'`;
        expect((await call('DELETE', `/customers/${ana}`, owner)).status).toBe(200);
        const [after] = await harness.client`SELECT sum(total_minor)::int AS total, count(*) filter (where customer_name = 'Ana' or customer_phone = '+56987654321')::int AS traces FROM resto_orders`;
        expect(after).toMatchObject({ total: before.total, traces: 0 });
    });
});

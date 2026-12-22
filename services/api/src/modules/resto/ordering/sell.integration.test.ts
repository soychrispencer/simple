/**
 * Fase 9 — venta del equipo, cuenta dividida, propina, descuentos y cambio de mesa,
 * contra PostgreSQL real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto venta del equipo (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let coffee: any;
    let cake: any;
    let tables: any[];
    const approved = new Map<string, any>();

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    const post = (url: string, user: RestoTestUser, body: unknown = {}, key: string = randomUUID()) =>
        harness.request('POST', `${base()}${url}`, user, body, { 'idempotency-key': key });
    const data = async (res: Response | Promise<Response>) => {
        const response = await res;
        const body = await json(response);
        if (!body.ok) throw new Error(`${response.status} ${JSON.stringify(body.error)}`);
        return body.data;
    };
    const get = async (url: string, user = owner) => data(harness.request('GET', `${base()}${url}`, user));
    const orderOf = async (id: string) => (await get('/orders')).find((item: any) => item.id === id);
    const tableOf = async (id: string) => (await get('/tables')).find((item: any) => item.id === id);
    const sell = (body: Record<string, unknown>, user = staff) => data(post('/orders', user, { items: [{ productId: coffee.id, quantity: 2 }, { productId: cake.id, quantity: 1 }], ...body }));
    const pay = (body: Record<string, unknown>, user = staff) => post('/payments', user, { method: 'card_manual', ...body });
    const flags = (patch: Record<string, boolean>, kitchen = false) => harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify({
        flags: { catalog: true, ordering: true, settlement: true, pos: true, kitchen: true, ...patch },
        capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: kitchen },
    })}::jsonb WHERE id = ${location.id}`;

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, [
            '0240_simpleresto_foundation', '0241_simpleresto_catalog', '0242_simpleresto_public_menu', '0243_simpleresto_tables_orders',
            '0244_simpleresto_kitchen', '0245_simpleresto_settlement', '0246_simpleresto_delivery', '0247_simpleresto_sell',
        ], {
            mercadoPago: {
                createCheckoutPreference: vi.fn(async (input: any) => ({ id: `pref-${input.externalReference}`, initPoint: `https://mp.test/${input.externalReference}`, sandboxInitPoint: null, amount: input.amount })),
                expireCheckoutPreference: vi.fn(async () => {}),
                getPaymentById: vi.fn(async (id: string) => approved.get(id)),
                searchPaymentsByExternalReference: vi.fn(async (ref: string) => [...approved.values()].filter((item) => item.external_reference === ref)),
                refreshToken: vi.fn(async () => null),
            } as any,
        });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        await harness.client`UPDATE users SET name = 'Garzón' WHERE id = ${staff.userId}`;
        location = await data(harness.request('POST', '/locations', owner, { name: 'Café Venta', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }));
        await flags({});
        coffee = await data(harness.request('POST', `${base()}/products`, owner, { name: 'Café', amountMinor: 1500, publish: true }));
        cake = await data(harness.request('POST', `${base()}/products`, owner, { name: 'Torta', amountMinor: 4000, publish: true }));
        tables = await data(harness.request('POST', `${base()}/tables/batch`, owner, { prefix: 'Mesa', from: 1, count: 12 }));
        await data(post('/shifts/open', staff, { openingFloatMinor: 10_000 }));
    }, 30_000);

    afterAll(async () => harness?.close());

    it('vende en mostrador: el servidor pone el precio y el pedido termina solo', async () => {
        const order = await sell({ channel: 'counter', customerName: 'Ana', totalMinor: 1 });
        expect(order).toMatchObject({ channel: 'counter', status: 'preparing', totalMinor: 7000, dueMinor: 7000, takenBy: 'Garzón', table: null });
        expect((await pay({ orderIds: [order.id] })).status).toBe(201);
        expect(await orderOf(order.id)).toMatchObject({ status: 'preparing', dueMinor: 0 });
        const served = await data(post(`/orders/${order.id}/serve`, staff, { expectedVersion: (await orderOf(order.id)).version }));
        expect(served.status).toBe('closed');

        // Al revés: primero se entrega y después se cobra.
        const later = await sell({ channel: 'takeaway' });
        const handed = await data(post(`/orders/${later.id}/serve`, staff, { expectedVersion: later.version }));
        expect(handed.status).toBe('served');
        await data(pay({ orderIds: [later.id] }));
        expect((await orderOf(later.id)).status).toBe('closed');
    });

    it('con pantalla de cocina el pedido entra como nuevo', async () => {
        await flags({}, true);
        expect((await sell({ channel: 'counter' })).status).toBe('received');
        await flags({});
    });

    it('un reintento no duplica, y respeta permisos, mesa y activación', async () => {
        const body = { channel: 'table', tableId: tables[0].id, items: [{ productId: coffee.id, quantity: 1 }] };
        const key = randomUUID();
        const [first, second] = [await data(post('/orders', staff, body, key)), await data(post('/orders', staff, body, key))];
        expect(second.id).toBe(first.id);
        expect((await tableOf(tables[0].id)).openOrders).toBe(1);
        expect((await post('/orders', outsider, body)).status).toBe(404);
        expect((await post('/orders', staff, { ...body, tableId: null })).status).toBe(400);
        expect((await post('/orders', staff, { ...body, channel: 'counter' })).status).toBe(400);
        expect((await post('/orders', staff, { ...body, tableId: randomUUID() })).status).toBe(404);
        expect((await harness.request('POST', `${base()}/orders`, staff, body)).status).toBe(400);
        await flags({ pos: false });
        expect((await post('/orders', staff, body)).status).toBeGreaterThanOrEqual(400);
        await flags({});
    });

    it('divide entre personas sin perder pesos y la mesa queda pagada al final', async () => {
        const one = await sell({ channel: 'table', tableId: tables[1].id });
        const two = await sell({ channel: 'table', tableId: tables[1].id, items: [{ productId: coffee.id, quantity: 2 }] });
        const orderIds = [one.id, two.id];
        const amounts: number[] = [];
        for (const parts of [3, 2, 1]) amounts.push((await data(pay({ orderIds: (await get('/orders')).filter((row: any) => orderIds.includes(row.id) && row.dueMinor > 0).map((row: any) => row.id), split: { kind: 'people', parts } }))).amountMinor);
        expect(amounts).toEqual([3334, 3333, 3333]);
        expect((await tableOf(tables[1].id)).unpaidTotalMinor).toBe(0);
        expect((await orderOf(two.id)).paidAt).not.toBeNull();
    });

    it('una cuenta a medio pagar no se da por pagada, ni se anula, ni se cierra', async () => {
        const order = await sell({ channel: 'table', tableId: tables[2].id });
        const part = await data(pay({ orderIds: [order.id], split: { kind: 'amount', amountMinor: 2000 } }));
        const current = await orderOf(order.id);
        expect(current).toMatchObject({ paidAt: null, paidMinor: 2000, dueMinor: 5000 });
        expect((await tableOf(tables[2].id)).unpaidTotalMinor).toBe(5000);
        expect((await post(`/orders/${order.id}/cancel`, owner, { expectedVersion: current.version })).status).toBe(409);
        const closing = await post(`/tables/${tables[2].id}/close`, staff, {});
        expect((await json(closing)).error.details.unpaidTotalMinor).toBe(5000);
        expect((await post('/orders/discount', owner, { orderIds: [order.id], kind: 'percent', value: 10, reason: 'Demora' })).status).toBe(409);
        expect((await pay({ orderIds: [order.id], split: { kind: 'amount', amountMinor: 5001 } })).status).toBe(400);
        await data(post(`/payments/${part.id}/refund`, owner, { reason: null }));
        expect(await orderOf(order.id)).toMatchObject({ paidMinor: 0, dueMinor: 7000 });
    });

    it('por productos: nadie paga dos veces lo mismo y anular lo libera', async () => {
        const order = await sell({ channel: 'table', tableId: tables[3].id });
        const [coffeeLine, cakeLine] = order.items;
        const split = (items: unknown[]) => ({ orderIds: [order.id], split: { kind: 'items', items } });
        const first = await data(pay(split([{ itemId: coffeeLine.id, quantity: 1 }])));
        expect(first.amountMinor).toBe(1500);
        expect((await orderOf(order.id)).items[0].paidQuantity).toBe(1);
        const again = await pay(split([{ itemId: coffeeLine.id, quantity: 2 }]));
        expect((await json(again)).error.details.reason).toBe('item_paid');
        // Dos cajeros a la vez por la última unidad: solo uno la cobra.
        const race = await Promise.all([0, 1].map(() => pay(split([{ itemId: coffeeLine.id, quantity: 1 }]))));
        expect(race.map((res) => res.status).sort()).toEqual([201, 409]);
        await data(post(`/payments/${first.id}/refund`, owner, { reason: null }));
        const rest = await data(pay(split([{ itemId: coffeeLine.id, quantity: 1 }, { itemId: cakeLine.id, quantity: 1 }])));
        expect(rest.amountMinor).toBe(5500);
        expect((await orderOf(order.id)).paidAt).not.toBeNull();
    });

    it('avisa si la cuenta cambió mientras se cobraba', async () => {
        const order = await sell({ channel: 'counter' });
        await data(post('/orders/discount', owner, { orderIds: [order.id], kind: 'percent', value: 10, reason: 'Cliente frecuente' }));
        const res = await pay({ orderIds: [order.id], expectedAmountMinor: 7000 });
        expect(res.status).toBe(409);
        expect((await json(res)).error.details).toMatchObject({ reason: 'amount_changed', amountMinor: 6300 });
    });

    it('la propina va aparte de la venta, a quien atendió, y cuadra la caja', async () => {
        const before = (await get('/till')).shift;
        const order = await sell({ channel: 'table', tableId: tables[4].id });
        const short = await pay({ orderIds: [order.id], method: 'cash', tipMinor: 700, receivedMinor: 7000 });
        expect(short.status).toBe(400);
        expect((await pay({ orderIds: [order.id], tipMinor: 7001 })).status).toBe(400);
        // Cobra el dueño, pero atendió el garzón.
        const payment = await data(pay({ orderIds: [order.id], method: 'cash', tipMinor: 700, receivedMinor: 10_000 }, owner));
        expect(payment).toMatchObject({ amountMinor: 7000, tipMinor: 700, changeMinor: 2300, tipFor: 'Garzón' });
        const after = (await get('/till')).shift;
        expect(after.salesMinor - before.salesMinor).toBe(7000);
        expect(after.expectedCashMinor - before.expectedCashMinor).toBe(7700);
        expect(after.tipsMinor - before.tipsMinor).toBe(700);
        expect(after.tipsByPerson).toEqual([{ name: 'Garzón', totalMinor: 700 }]);
        expect((await orderOf(order.id)).paidMinor).toBe(7000);
        expect((await get('/reports/sales')).tipsMinor).toBe(700);

        await data(post(`/payments/${payment.id}/refund`, owner, { reason: null }));
        const undone = (await get('/till')).shift;
        expect([undone.expectedCashMinor, undone.tipsMinor]).toEqual([before.expectedCashMinor, before.tipsMinor]);
    });

    it('Mercado Pago cobra la parte más la propina y solo acepta ese monto', async () => {
        await harness.client`INSERT INTO resto_mercadopago_accounts (account_id, mp_access_token) VALUES (${owner.accountId}, 'token-de-prueba') ON CONFLICT DO NOTHING`;
        const order = await sell({ channel: 'counter' });
        const link = await data(post('/payments/link', staff, { orderIds: [order.id], split: { kind: 'people', parts: 2 }, tipMinor: 350 }));
        expect(link).toMatchObject({ status: 'pending', amountMinor: 3500, tipMinor: 350 });
        const provider = { id: '9001', status: 'approved', external_reference: link.id, transaction_amount: 3500, currency_id: 'CLP' };
        approved.set('9001', provider);
        expect((await data(post(`/payments/${link.id}/sync`, staff))).status).toBe('pending');
        approved.set('9001', { ...provider, transaction_amount: 3850 });
        expect(await data(post(`/payments/${link.id}/sync`, staff))).toMatchObject({ status: 'captured', needsReview: false, tipFor: 'Garzón' });
        expect(await orderOf(order.id)).toMatchObject({ dueMinor: 3500, paidAt: null });
        const rest = await data(pay({ orderIds: [order.id] }));
        expect(rest.amountMinor).toBe(3500);
    });

    it('descuenta con motivo y permiso, recalcula el impuesto y admite cortesías', async () => {
        const one = await sell({ channel: 'table', tableId: tables[5].id });
        const two = await sell({ channel: 'table', tableId: tables[5].id, items: [{ productId: coffee.id, quantity: 2 }] });
        const orderIds = [one.id, two.id];
        const discount = (body: object, user = owner) => post('/orders/discount', user, { orderIds, ...body });
        expect((await discount({ kind: 'percent', value: 10, reason: 'Amigo' }, staff)).status).toBe(403);
        expect((await discount({ kind: 'percent', value: 10 })).status).toBe(400);
        expect((await discount({ kind: 'percent', value: 101, reason: 'x' })).status).toBe(400);
        expect((await discount({ kind: 'amount', value: 10_001, reason: 'x' })).status).toBe(400);
        await data(discount({ kind: 'amount', value: 999, reason: 'Demora' }));
        const rows = [await orderOf(one.id), await orderOf(two.id)];
        expect(rows.reduce((sum, row) => sum + row.discountMinor, 0)).toBe(999);
        expect(rows[0].taxMinor).toBe(Math.round((rows[0].totalMinor * 1900) / 11_900));
        await data(discount({ kind: 'percent', value: 100, reason: 'Cortesía de la casa' }));
        expect((await tableOf(tables[5].id)).unpaidTotalMinor).toBe(0);
        await data(discount({ kind: 'none' }));
        expect(await orderOf(one.id)).toMatchObject({ discountMinor: 0, discountReason: null, totalMinor: 7000 });
        await data(discount({ kind: 'percent', value: 100, reason: 'Cortesía de la casa' }));
        expect((await post(`/tables/${tables[5].id}/close`, staff, {})).status).toBe(200);
    });

    it('cambia de mesa y une cuentas', async () => {
        const order = await sell({ channel: 'table', tableId: tables[6].id });
        const moved = await data(post(`/tables/${tables[6].id}/move`, staff, { targetTableId: tables[7].id }));
        expect(moved).toMatchObject({ id: tables[7].id, openOrders: 1 });
        expect((await tableOf(tables[6].id)).state).toBe('free');
        expect((await orderOf(order.id)).table.name).toBe('Mesa 8');
        await sell({ channel: 'table', tableId: tables[8].id });
        // Dos cambios cruzados no se traban y no se pierde ningún pedido.
        await Promise.all([
            post(`/tables/${tables[7].id}/move`, staff, { targetTableId: tables[8].id }),
            post(`/tables/${tables[8].id}/move`, staff, { targetTableId: tables[7].id }),
        ]);
        const both = [await tableOf(tables[7].id), await tableOf(tables[8].id)];
        expect(both.reduce((sum, table) => sum + table.openTotalMinor, 0)).toBe(14_000);
        expect((await post(`/tables/${tables[6].id}/move`, staff, { targetTableId: tables[6].id })).status).toBe(400);
        expect((await post(`/tables/${tables[6].id}/move`, staff, { targetTableId: tables[7].id })).status).toBe(409);
    });
});

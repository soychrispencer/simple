/** Fase 16 — pedidos de Uber Eats y Rappi contra PostgreSQL real, con las apps simuladas. */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DeliveryAppError, type ExternalOrder } from '../../delivery-apps/types.js';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { expireChannelOrders, pollNextChannel, processNextChannelOrder, restoChannelHandler } from './orders.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto apps de delivery (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let location: any;
    let croissant: any;
    const remote = new Map<string, ExternalOrder>();
    let inbox: ExternalOrder[] = [];
    let failWith: DeliveryAppError | null = null;
    const login = vi.fn(async (_id: string, secret: string) => {
        if (secret === 'mala') throw new DeliveryAppError('invalid_client', 401);
        return { accessToken: 'token', expiresAt: new Date(Date.now() + 3_600_000) };
    });
    const act = () => vi.fn(async () => { if (failWith) throw failWith; });
    const uber = { login, verifyStore: vi.fn(async () => 'Café en Uber'), getOrder: vi.fn(async (_t: string, id: string) => remote.get(id)!), accept: act(), reject: act(), cancel: act() };
    const rappi = { login, verifyStore: vi.fn(async () => null), listNew: vi.fn(async () => inbox), accept: act(), reject: act(), ready: act(), subscribe: vi.fn(async () => 'clave-rappi') };
    const gateways = { uber_eats: uber, rappi } as any;

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    const call = (method: string, url: string, user: RestoTestUser, body?: unknown) => harness.request(method, `${base()}${url}`, user, body, { 'idempotency-key': randomUUID() });
    const orders = async () => (await json(await call('GET', '/orders', owner))).data as any[];
    const orderOf = async (displayId: string) => (await orders()).find((item) => item.app?.displayId === displayId);
    const external = (id: string, patch: Partial<ExternalOrder> = {}): ExternalOrder => ({
        externalId: id, storeId: 'tienda-1', displayId: id, state: 'new', customerName: 'Ana P', note: null, currency: 'CLP',
        items: [{ reference: null, name: 'CROISSANT', note: null, quantity: 2, basePriceMinor: 3000, unitPriceMinor: 3500, modifiers: [{ group: 'Relleno', option: 'Manjar', priceDeltaMinor: 500 }] }],
        subtotalMinor: 7000, discountMinor: 0, placedAt: new Date(), readyFor: null, ...patch,
    });
    const notify = (type: string, id: string, secret = 'secreto-uber', store = 'tienda-1') => {
        const raw = { event_type: type, event_id: randomUUID(), meta: { resource_id: id, user_id: store, status: 'pos' } };
        return harness.request('POST', '/public/channels/uber_eats/webhook', null, raw, { 'x-uber-signature': createHmac('sha256', secret).update(JSON.stringify(raw)).digest('hex') });
    };
    /** Publica los eventos y avisa a la app todo lo pendiente. */
    const flush = async () => {
        await publishOutboxBatch(harness.db, [restoChannelHandler], { batchSize: 500 });
        while (await processNextChannelOrder(harness.db, gateways));
    };

    beforeAll(async () => {
        vi.stubEnv('API_BASE_URL', 'https://api.ejemplo.test');
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { channels: gateways });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Café Apps', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        const settings = { flags: { catalog: true, ordering: true, settlement: true, channels: true } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        croissant = (await json(await call('POST', '/products', owner, { name: 'Croissant', amountMinor: 2500, publish: true }))).data;
    }, 30_000);
    afterAll(async () => {
        vi.unstubAllEnvs();
        await harness?.close();
    });

    it('conecta con credenciales válidas, las guarda cifradas y no las devuelve', async () => {
        const input = { storeId: 'tienda-1', clientId: 'cliente', clientSecret: 'secreto-uber' };
        expect((await call('PUT', '/channels/uber_eats', staff, input)).status).toBe(403);
        expect((await call('PUT', '/channels/uber_eats', owner, { ...input, clientSecret: 'mala' })).status).toBe(400);
        const connected = await json(await call('PUT', '/channels/uber_eats', owner, input));
        expect(connected.data[0]).toMatchObject({ connected: true, storeName: 'Café en Uber', webhookUrl: 'https://api.ejemplo.test/api/resto/v1/public/channels/uber_eats/webhook' });
        expect((await json(await call('PUT', '/channels/rappi', owner, { storeId: '900', clientId: 'cliente', clientSecret: 'secreto-rappi' }))).data[1]).toMatchObject({ connected: true, cancelNotices: true });
        expect(JSON.stringify(connected)).not.toContain('secreto-uber');
        const rows = await harness.client`SELECT client_secret, access_token FROM resto_channel_accounts`;
        expect(rows.every((row) => row.client_secret.startsWith('enc1.') && row.access_token.startsWith('enc1.'))).toBe(true);
    });

    it('recibe un pedido firmado una sola vez, ya pagado y con sus montos', async () => {
        remote.set('U1', external('U1', { discountMinor: 1000 }));
        expect((await notify('orders.notification', 'U1', 'otro')).status).toBe(401);
        expect((await notify('orders.notification', 'U1', 'secreto-uber', 'ajena')).status).toBe(401);
        expect((await notify('orders.notification', 'U1')).status).toBe(200);
        expect((await notify('orders.notification', 'U1')).status).toBe(200);
        expect((await orders()).filter((item) => item.app?.displayId === 'U1')).toHaveLength(1);
        const order = await orderOf('U1');
        expect(order).toMatchObject({ source: 'uber_eats', channel: 'takeaway', status: 'received', totalMinor: 6000, discountMinor: 1000, dueMinor: 0, app: { state: 'new' } });
        const [item] = await harness.client`SELECT product_id FROM resto_order_items WHERE order_id = ${order.id}`;
        expect(item.product_id).toBe(croissant.id);

        await call('POST', `/orders/${order.id}/accept`, staff, { expectedVersion: order.version });
        await flush();
        expect(uber.accept).toHaveBeenCalledWith('token', 'U1', 20, order.id);
        expect((await orderOf('U1')).app).toMatchObject({ state: 'accepted', error: null });
        // Con caja o sin ella, el cobro de la app no se devuelve a mano.
        const [payment] = await harness.client`SELECT id, status FROM resto_payments WHERE method = 'platform'`;
        expect((await call('POST', `/payments/${payment.id}/refund`, owner, {})).status).toBe(409);
    });

    it('rechazar avisa a la app y la venta deja de contar', async () => {
        remote.set('U2', external('U2'));
        await notify('orders.notification', 'U2');
        const order = await orderOf('U2');
        expect((await call('POST', `/orders/${order.id}/cancel`, owner, { expectedVersion: order.version, reason: 'Sin masa' })).status).toBe(200);
        await flush();
        expect(uber.reject).toHaveBeenCalledWith('token', 'U2', 'Sin masa');
        const [payment] = await harness.client`SELECT p.status FROM resto_payments p JOIN resto_payment_orders l ON l.payment_id = p.id WHERE l.order_id = ${order.id}`;
        expect(payment.status).toBe('refunded');
    });

    it('si la app cancela, se anula aquí sin devolverle el aviso', async () => {
        remote.set('U3', external('U3'));
        await notify('orders.notification', 'U3');
        remote.set('U3', external('U3', { state: 'cancelled' }));
        const calls = uber.reject.mock.calls.length + uber.cancel.mock.calls.length;
        expect((await notify('orders.cancel', 'U3')).status).toBe(200);
        await flush();
        expect(await orderOf('U3')).toMatchObject({ status: 'cancelled', cancelReason: 'Cancelado en Uber Eats', app: { state: 'cancelled' } });
        expect(uber.reject.mock.calls.length + uber.cancel.mock.calls.length).toBe(calls);
    });

    it('Rappi: consulta, toma solo, avisa listo en orden y respeta cancelaciones firmadas', async () => {
        await call('PATCH', '/channels/rappi', owner, { autoAccept: true, prepMinutes: 25 });
        inbox = [external('R1', { storeId: '900' }), external('R2', { storeId: '900', currency: 'COP' })];
        await harness.client`UPDATE resto_channel_accounts SET next_poll_at = now() - interval '1 second' WHERE provider = 'rappi'`;
        expect(await pollNextChannel(harness.db, gateways)).toBe(true);
        expect(await pollNextChannel(harness.db, gateways)).toBe(false);
        expect(await orderOf('R2')).toBeUndefined();
        const order = await orderOf('R1');
        expect(order.status).toBe('preparing');
        await call('POST', `/orders/${order.id}/ready`, staff, { expectedVersion: order.version });
        await flush();
        expect(rappi.accept).toHaveBeenCalledWith('token', 'R1', 25, order.id);
        expect(rappi.ready).toHaveBeenCalledWith('token', 'R1');
        expect(rappi.accept.mock.invocationCallOrder[0]).toBeLessThan(rappi.ready.mock.invocationCallOrder[0]);
        expect((await orderOf('R1')).app.state).toBe('ready');

        const cancel = (secret: string) => {
            const raw = { event: 'canceled_with_charge', order_id: 'R1', store_id: '900' };
            const sign = createHmac('sha256', secret).update(`5.${JSON.stringify(raw)}`).digest('hex');
            return harness.request('POST', '/public/channels/rappi/webhook', null, raw, { 'rappi-signature': `t=5,sign=${sign}` });
        };
        expect((await cancel('otra')).status).toBe(401);
        expect((await cancel('clave-rappi')).status).toBe(200);
        expect((await orderOf('R1')).status).toBe('cancelled');
        expect(await json(await harness.request('POST', '/public/channels/rappi/webhook', null, { store_id: 900 }))).toMatchObject({ status: 'OK' });
        expect((await harness.request('POST', '/public/channels/rappi/webhook', null, { store_id: 1 })).status).toBe(404);
    });

    it('un aviso que no llega se reintenta, y si la app lo niega se le dice al equipo', async () => {
        remote.set('U4', external('U4'));
        await notify('orders.notification', 'U4');
        const order = await orderOf('U4');
        failWith = new DeliveryAppError('caída', 503);
        await call('POST', `/orders/${order.id}/accept`, staff, { expectedVersion: order.version });
        await flush();
        expect((await orderOf('U4')).app).toMatchObject({ state: 'new', error: null });
        failWith = new DeliveryAppError('no', 400);
        await harness.client`UPDATE resto_channel_orders SET next_attempt_at = now() - interval '1 second' WHERE external_id = 'U4'`;
        await flush();
        expect((await orderOf('U4')).app.error).toContain('no confirmó');
        failWith = null;
    });

    it('lo que nadie toma a tiempo se anula solo', async () => {
        remote.set('U5', external('U5'));
        await notify('orders.notification', 'U5');
        expect(await expireChannelOrders(harness.db)).toBe(false);
        await harness.client`UPDATE resto_channel_orders SET accept_by = now() - interval '5 minutes' WHERE external_id = 'U5'`;
        expect(await expireChannelOrders(harness.db)).toBe(true);
        expect(await orderOf('U5')).toMatchObject({ status: 'cancelled', cancelReason: 'Venció el plazo para tomarlo en Uber Eats' });
    });
});

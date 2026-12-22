/**
 * Fase 6 — delivery con Uber Direct, contra PostgreSQL real y con Uber y Mercado
 * Pago simulados. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { UberDirectError, type UberDirectDelivery } from '../../uber-direct/service.js';
import { restoTimelineHandler } from '../reactions/timeline.js';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const SIGNING_KEY = 'clave-de-firma';
const PICKUP = { street: 'Av. Italia 1000', city: 'Providencia', state: 'Región Metropolitana', zip: null, phone: '9 1111 1111', notes: null };

describe.skipIf(!databaseUrl)('SimpleResto delivery (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let product: any;

    const uberState = { fee: 3500, quoteTtlMs: 15 * 60_000, deliveries: new Map<string, UberDirectDelivery>(), createError: null as Error | null, updated: 0 };
    const uber = {
        requestToken: vi.fn(async (_id: string, secret: string) => {
            if (secret === 'secreto-malo') throw new UberDirectError('no', 401, 'invalid_client');
            return { accessToken: 'token', expiresAt: new Date(Date.now() + 86_400_000) };
        }),
        verifyCustomer: vi.fn(async (auth: any) => {
            if (auth.customerId === 'cus_ajeno') throw new UberDirectError('no', 404, 'customer_not_found');
        }),
        createQuote: vi.fn(async (_auth: any, input: any) => {
            if (input.dropoff.city === 'Lejos') throw new UberDirectError('fuera', 400, 'address_undeliverable');
            return { id: `dqt_${randomUUID()}`, feeMinor: uberState.fee, currency: 'CLP', expiresAt: new Date(Date.now() + uberState.quoteTtlMs), etaMinutes: 35 };
        }),
        createDelivery: vi.fn(async (_auth: any, input: any) => {
            if (uberState.createError) throw uberState.createError;
            const known = [...uberState.deliveries.values()].find((item) => item.externalId === input.externalId);
            if (known) return known;
            const delivery: UberDirectDelivery = {
                id: `del_${randomUUID()}`, externalId: input.externalId, status: 'pending', feeMinor: uberState.fee,
                trackingUrl: 'https://delivery.uber.com/orders/1', courier: null, dropoffEta: null, liveMode: false, updatedAt: new Date(2030, 0, 1),
            };
            uberState.deliveries.set(delivery.id, delivery);
            return delivery;
        }),
        getDelivery: vi.fn(async (_auth: any, id: string) => {
            const found = uberState.deliveries.get(id);
            if (!found) throw new UberDirectError('no', 404, 'delivery_not_found');
            return found;
        }),
        cancelDelivery: vi.fn(async (_auth: any, id: string) => { advance(id, 'canceled'); }),
    };
    const mercadoPago = {
        createCheckoutPreference: vi.fn(async (input: any) => ({ id: `pref-${input.externalReference}`, initPoint: `https://mp.test/${input.externalReference}`, sandboxInitPoint: null })),
        expireCheckoutPreference: vi.fn(async () => {}),
        getPaymentById: vi.fn(),
        searchPaymentsByExternalReference: vi.fn(async () => []),
        refreshToken: vi.fn(async () => null),
    };

    function advance(id: string, status: UberDirectDelivery['status']) {
        uberState.updated += 1;
        uberState.deliveries.set(id, { ...uberState.deliveries.get(id)!, status, courier: { name: 'Alex', phone: '+56900000000', vehicle: 'car' }, updatedAt: new Date(2030, 0, 2, 0, 0, uberState.updated) });
    }

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    let ip = 0;
    const publicPost = (url: string, body: unknown, key: string = randomUUID()) => {
        ip += 1;
        return harness.request('POST', `/public${url}`, null, body, { 'idempotency-key': key, 'x-forwarded-for': `10.2.${Math.floor(ip / 250)}.${ip % 250}` });
    };
    let phone = 0;
    const recipient = (patch: Record<string, unknown> = {}) => {
        phone += 1;
        return { name: 'Camila', phone: `9 2000 ${String(phone).padStart(4, '0')}`, street: 'Los Leones 200', unit: 'Depto 31', city: 'Providencia', notes: 'Citófono malo', ...patch };
    };
    const quote = async (patch = {}) => (await json(await publicPost(`/menus/${location.slug}/delivery/quote`, recipient(patch)))).data;
    async function placeOrder() {
        const { quoteId } = await quote();
        const placed = (await json(await publicPost(`/menus/${location.slug}/delivery/orders`, { quoteId, items: [{ productId: product.id, quantity: 2 }] }))).data;
        return { ...await orderBy((item) => item.number === placed.number), trackingToken: placed.trackingToken };
    }
    const orderBy = async (match: (item: any) => boolean) => (await json(await harness.request('GET', `${base()}/orders`, owner))).data.find(match);
    const orderOf = (id: string) => orderBy((item) => item.id === id);
    const act = (id: string, action: string, body: unknown = {}, user = staff) => harness.request('POST', `${base()}/orders/${id}/delivery/${action}`, user, body);
    const markPaid = (id: string) => harness.client`UPDATE resto_orders SET paid_at = now() WHERE id = ${id}`;
    const deliveryIdOf = async (id: string) => (await harness.client`SELECT delivery_id FROM resto_delivery_dispatch WHERE order_id = ${id}`)[0].delivery_id as string;
    function webhook(body: unknown, key = SIGNING_KEY) {
        const raw = JSON.stringify(body);
        return harness.app.request(`/public/uber-direct/webhook/${owner.accountId}`, { method: 'POST', body: raw, headers: { 'x-uber-signature': createHmac('sha256', key).update(raw).digest('hex') } });
    }
    const notify = (deliveryId: string, externalId: string | null = null) => webhook({ kind: 'event.delivery_status', delivery_id: deliveryId, data: { id: deliveryId, external_id: externalId } });

    beforeAll(async () => {
        vi.stubEnv('API_BASE_URL', 'https://api.ejemplo.test');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        harness = await createRestoHarness(databaseUrl as string, [
            '0240_simpleresto_foundation',
            '0241_simpleresto_catalog',
            '0242_simpleresto_public_menu',
            '0243_simpleresto_tables_orders',
            '0244_simpleresto_kitchen',
            '0245_simpleresto_settlement',
            '0246_simpleresto_delivery',
            '0247_simpleresto_sell',
        ], { mercadoPago: mercadoPago as any, uberDirect: uber as any });
        await harness.client.unsafe(`
            CREATE TABLE timeline_events (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(), idempotency_key varchar(255), type varchar(80) NOT NULL,
                occurred_at timestamp NOT NULL DEFAULT now(), vertical varchar(20) NOT NULL, business_id uuid NOT NULL,
                person_kind varchar(40), person_id varchar(80), subject_kind varchar(60) NOT NULL, subject_id varchar(80) NOT NULL,
                actor varchar(40) NOT NULL, payload jsonb, created_at timestamp NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX ON timeline_events (idempotency_key) WHERE idempotency_key IS NOT NULL;
        `);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, {
            name: 'Café Reparto', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago',
        }))).data;
        const settings = {
            publicMenu: true,
            flags: { catalog: true, ordering: true, settlement: true, public_menu: true, delivery: true },
            capabilities: { hasTables: true, hasDelivery: true, hasInventory: false, hasKitchen: false },
        };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        product = (await json(await harness.request('POST', `${base()}/products`, owner, { name: 'Torta', amountMinor: 5000, publish: true }))).data;
    }, 30_000);

    beforeEach(() => {
        uberState.fee = 3500;
        uberState.quoteTtlMs = 15 * 60_000;
        uberState.createError = null;
    });

    afterAll(async () => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
        await harness?.close();
    });

    it('no ofrece delivery hasta conectar Uber y completar el retiro', async () => {
        const menuDelivery = async () => (await json(await harness.request('GET', `/public/menus/${location.slug}`, null))).data.location.delivery;
        expect(await menuDelivery()).toBe(false);
        expect((await publicPost(`/menus/${location.slug}/delivery/quote`, recipient())).status).toBe(404);

        const credentials = { customerId: 'cus_1', clientId: 'cliente-1', clientSecret: 'secreto-bueno', testMode: true };
        const connect = (body: unknown, user = owner) => harness.request('PUT', `${base()}/delivery/connection`, user, body);
        expect((await connect(credentials, staff)).status).toBe(403);
        expect((await connect(credentials, outsider)).status).toBe(404);
        expect((await json(await connect({ ...credentials, clientSecret: 'secreto-malo' }))).error.details.fieldErrors).toHaveProperty('clientSecret');
        expect((await json(await connect({ ...credentials, customerId: 'cus_ajeno' }))).error.details.fieldErrors).toHaveProperty('customerId');

        const connected = await connect(credentials);
        expect(connected.status).toBe(200);
        const body = await connected.text();
        expect(body).not.toContain('secreto-bueno');
        expect(JSON.parse(body).data).toMatchObject({ connected: true, testMode: true, webhookReady: false, webhookUrl: `https://api.ejemplo.test/api/resto/v1/public/uber-direct/webhook/${owner.accountId}` });
        const keyed = await (await harness.request('PUT', `${base()}/delivery/connection/webhook-key`, owner, { webhookSigningKey: SIGNING_KEY })).text();
        expect(keyed).not.toContain(SIGNING_KEY);
        expect(JSON.parse(keyed).data.webhookReady).toBe(true);
        expect(await menuDelivery()).toBe(false);

        const current = (await json(await harness.request('GET', base(), owner))).data;
        const patch = (deliveryPickup: unknown) => harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: current.version, deliveryPickup });
        expect((await json(await patch({ ...PICKUP, phone: '123456' }))).error.details.fieldErrors).toHaveProperty(['deliveryPickup.phone']);
        expect((await json(await patch(PICKUP))).data.settings.deliveryPickup.phone).toBe('+56911111111');
        expect(await menuDelivery()).toBe(true);
    });

    it('cotiza y crea el pedido con el costo que guardó el servidor', async () => {
        const quoted = await quote();
        expect(quoted).toMatchObject({ feeMinor: 3500, currency: 'CLP', etaMinutes: 35 });
        expect(uber.createQuote.mock.lastCall![1].dropoff).toMatchObject({ street: 'Los Leones 200', state: 'Región Metropolitana', country: 'CL' });

        const key = randomUUID();
        const body = { quoteId: quoted.quoteId, items: [{ productId: product.id, quantity: 2 }], feeMinor: 1, totalMinor: 1 };
        const placed = await publicPost(`/menus/${location.slug}/delivery/orders`, body, key);
        expect(placed.status).toBe(201);
        const order = (await json(placed)).data;
        expect(order).toMatchObject({ channel: 'delivery', tableName: null, subtotalMinor: 10_000, deliveryFeeMinor: 3500, totalMinor: 13_500, delivery: { status: 'waiting', address: 'Los Leones 200, Depto 31, Providencia' } });
        const again = await publicPost(`/menus/${location.slug}/delivery/orders`, body, key);
        expect((await json(again)).data.number).toBe(order.number);
        const reused = await publicPost(`/menus/${location.slug}/delivery/orders`, body);
        expect((await json(reused)).error.details.reason).toBe('quote_expired');

        const inPanel = await orderBy((item) => item.number === order.number);
        expect(inPanel).toMatchObject({ channel: 'delivery', customerName: 'Camila', delivery: { recipientPhone: expect.stringMatching(/^\+569/), notes: 'Citófono malo' } });
        const tracked = JSON.stringify((await json(await harness.request('GET', `/public/orders/${order.trackingToken}`, null))).data);
        expect(tracked).not.toContain('+569');
        expect(tracked).not.toContain('providerFeeMinor');
    });

    it('explica direcciones fuera de cobertura, teléfonos malos y cotizaciones vencidas', async () => {
        const far = await publicPost(`/menus/${location.slug}/delivery/quote`, recipient({ city: 'Lejos' }));
        expect([far.status, (await json(far)).error.details.reason]).toEqual([409, 'undeliverable']);
        const badPhone = await publicPost(`/menus/${location.slug}/delivery/quote`, recipient({ phone: '123456' }));
        expect((await json(badPhone)).error.details.fieldErrors).toHaveProperty('phone');
        uberState.quoteTtlMs = -1;
        const { quoteId } = await quote();
        const late = await publicPost(`/menus/${location.slug}/delivery/orders`, { quoteId, items: [{ productId: product.id, quantity: 1 }] });
        expect((await json(late)).error.details.reason).toBe('quote_expired');
    });

    it('no cotiza con el local cerrado, pero respeta una cotización ya entregada', async () => {
        const setHours = async (openingHours: unknown) => {
            const { version } = (await json(await harness.request('GET', base(), owner))).data;
            expect((await harness.request('PATCH', `${base()}/settings`, owner, { expectedVersion: version, openingHours })).status).toBe(200);
        };
        const { quoteId } = await quote({ phone: '9 7777 7777' });
        // Solo abre un minuto, un día que no es hoy ni mañana.
        const day = ((new Date().getUTCDay() + 3) % 7) + 1;
        await setHours([{ day, opens: '12:00', closes: '12:01' }]);
        const closed = await publicPost(`/menus/${location.slug}/delivery/quote`, recipient());
        expect([closed.status, (await json(closed)).error.details.reason]).toEqual([409, 'closed']);
        expect((await publicPost(`/menus/${location.slug}/delivery/orders`, { quoteId, items: [{ productId: product.id, quantity: 1 }] })).status).toBe(201);
        await setHours(null);
    });

    it('frena varios pedidos sin tomar del mismo teléfono', async () => {
        const results: number[] = [];
        for (let i = 0; i < 4; i += 1) {
            const { quoteId } = await quote({ phone: '9 8888 8888' });
            results.push((await publicPost(`/menus/${location.slug}/delivery/orders`, { quoteId, items: [{ productId: product.id, quantity: 1 }] })).status);
        }
        expect(results).toEqual([201, 201, 201, 409]);
    });

    it('no despacha sin pago salvo que lo decida el dueño', async () => {
        const order = await placeOrder();
        const unpaid = await act(order.id, 'request');
        expect([unpaid.status, (await json(unpaid)).error.details.reason]).toEqual([412, 'unpaid']);
        expect((await act(order.id, 'request', { allowUnpaid: true })).status).toBe(403);
        expect((await act(order.id, 'request', {}, outsider)).status).toBe(404);
        expect((await json(await act(order.id, 'request', { allowUnpaid: true }, owner))).data.delivery.status).toBe('pending');
    });

    it('sigue el reparto por webhook hasta cerrar el pedido y lo deja en el timeline', async () => {
        const order = await placeOrder();
        await markPaid(order.id);
        const requested = (await json(await act(order.id, 'request'))).data;
        expect(requested.delivery).toMatchObject({ status: 'pending', test: true, trackingUrl: 'https://delivery.uber.com/orders/1' });
        expect(uber.createDelivery.mock.lastCall![1]).toMatchObject({ totalMinor: 10_000, simulateCourier: true });
        const calls = uber.createDelivery.mock.calls.length;
        await act(order.id, 'request');
        expect(uber.createDelivery.mock.calls.length).toBe(calls);

        const id = await deliveryIdOf(order.id);
        advance(id, 'pickup');
        expect((await webhook({ kind: 'event.delivery_status', delivery_id: id }, 'otra-clave')).status).toBe(401);
        expect((await orderOf(order.id)).delivery.status).toBe('pending');
        expect((await notify(id)).status).toBe(200);
        expect((await orderOf(order.id)).delivery).toMatchObject({ status: 'pickup', courier: { name: 'Alex' } });
        const active = await orderOf(order.id);
        expect((await json(await harness.request('POST', `${base()}/orders/${order.id}/cancel`, owner, { expectedVersion: active.version }))).error.code).toBe('conflict');
        expect((await harness.request('DELETE', `${base()}/delivery/connection`, owner)).status).toBe(409);

        // Una lectura vieja que llega tarde no hace retroceder el reparto.
        const stale = uberState.deliveries.get(id)!;
        advance(id, 'dropoff');
        await notify(id);
        const newest = uberState.deliveries.get(id)!;
        uberState.deliveries.set(id, stale);
        await notify(id);
        expect((await orderOf(order.id)).delivery.status).toBe('dropoff');
        uberState.deliveries.set(id, newest);

        advance(id, 'delivered');
        await Promise.all([notify(id), notify(id)]);
        expect(await orderOf(order.id)).toMatchObject({ status: 'closed', delivery: { status: 'delivered' } });

        await publishOutboxBatch(harness.db, [restoTimelineHandler], { batchSize: 500 });
        const rows = await harness.client`SELECT payload->>'to' AS "to" FROM timeline_events WHERE type = 'delivery.status_changed' AND payload->>'orderId' = ${order.id} ORDER BY occurred_at`;
        expect(rows.map((row) => row.to)).toEqual(['pending', 'pickup', 'dropoff', 'delivered']);
    });

    it('sin webhook, el seguimiento del cliente relee el reparto una vez por minuto', async () => {
        const order = await placeOrder();
        await act(order.id, 'request', { allowUnpaid: true }, owner);
        const id = await deliveryIdOf(order.id);
        const [{ tracking_token: token }] = await harness.client`SELECT tracking_token FROM resto_orders WHERE id = ${order.id}`;
        const track = async () => (await json(await harness.request('GET', `/public/orders/${token}`, null))).data;
        advance(id, 'dropoff');
        const reads = () => uber.getDelivery.mock.calls.filter((call: any[]) => call[1] === id).length;
        const before = reads();
        await track();
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(reads()).toBe(before);

        await harness.client`UPDATE resto_delivery_dispatch SET updated_at = now() - interval '2 minutes' WHERE order_id = ${order.id}`;
        await Promise.all([track(), track(), track()]);
        await vi.waitFor(async () => expect((await track()).delivery.status).toBe('dropoff'));
        expect(reads()).toBe(before + 1);
    });

    it('avisa si el despacho subió y solo sigue con el costo aceptado', async () => {
        const order = await placeOrder();
        await markPaid(order.id);
        await harness.client`UPDATE resto_delivery_dispatch SET quote_expires_at = now() WHERE order_id = ${order.id}`;
        uberState.fee = 4200;
        const raised = await json(await act(order.id, 'request'));
        expect(raised.error.details).toMatchObject({ reason: 'fee_increased', chargedMinor: 3500, feeMinor: 4200 });
        expect((await json(await act(order.id, 'request', { acceptFeeMinor: 4000 }))).error.details.reason).toBe('fee_increased');
        const accepted = (await json(await act(order.id, 'request', { acceptFeeMinor: 4200 }))).data;
        expect(accepted).toMatchObject({ totalMinor: 13_500, delivery: { status: 'pending', feeMinor: 3500, providerFeeMinor: 4200 } });
    });

    it('sin respuesta de Uber reintenta con la misma clave; con rechazo vuelve a esperar', async () => {
        const order = await placeOrder();
        await markPaid(order.id);
        uberState.createError = new UberDirectError('timeout', 0, 'network');
        expect((await json(await act(order.id, 'request'))).error.details.reason).toBe('delivery_unconfirmed');
        const firstKey = uber.createDelivery.mock.lastCall![1].idempotencyKey;
        expect((await orderOf(order.id)).delivery.status).toBe('requesting');
        uberState.createError = null;
        expect((await json(await act(order.id, 'request'))).error.details.reason).toBe('in_progress');
        await harness.client`UPDATE resto_delivery_dispatch SET requested_at = now() - interval '1 minute' WHERE order_id = ${order.id}`;
        expect((await json(await act(order.id, 'request'))).data.delivery.status).toBe('pending');
        expect(uber.createDelivery.mock.lastCall![1].idempotencyKey).toBe(firstKey);

        const rejected = await placeOrder();
        await markPaid(rejected.id);
        uberState.createError = new UberDirectError('no', 400, 'address_undeliverable');
        expect((await json(await act(rejected.id, 'request'))).error.details.reason).toBe('undeliverable');
        expect((await orderOf(rejected.id)).delivery).toMatchObject({ status: 'waiting', lastError: expect.any(String) });
    });

    it('adopta por webhook una entrega cuya respuesta se perdió', async () => {
        const order = await placeOrder();
        await markPaid(order.id);
        uberState.createError = new UberDirectError('timeout', 0, 'network');
        await act(order.id, 'request');
        const externalId = uber.createDelivery.mock.lastCall![1].externalId;
        const id = `del_${randomUUID()}`;
        uberState.deliveries.set(id, { id, externalId, status: 'pickup', feeMinor: 3500, trackingUrl: null, courier: null, dropoffEta: null, liveMode: false, updatedAt: new Date(2030, 0, 1) });
        await notify(id, externalId);
        expect((await orderOf(order.id)).delivery.status).toBe('pickup');
        expect(await deliveryIdOf(order.id)).toBe(id);
    });

    it('dos personas a la vez piden un solo repartidor', async () => {
        const order = await placeOrder();
        await markPaid(order.id);
        const before = uberState.deliveries.size;
        await Promise.all([act(order.id, 'request'), act(order.id, 'request', {}, owner)]);
        expect(uberState.deliveries.size).toBe(before + 1);
        expect((await orderOf(order.id)).delivery.status).toBe('pending');
    });

    it('cancela el reparto, permite pedir otro y después anular el pedido', async () => {
        const order = await placeOrder();
        await act(order.id, 'request', { allowUnpaid: true }, owner);
        const first = await deliveryIdOf(order.id);
        expect((await act(order.id, 'cancel')).status).toBe(403);
        expect((await json(await act(order.id, 'cancel', {}, owner))).data.delivery).toMatchObject({ status: 'canceled', trackingUrl: null, courier: null, dropoffEta: null });
        await act(order.id, 'request', { allowUnpaid: true }, owner);
        expect(await deliveryIdOf(order.id)).not.toBe(first);
        await notify(first);
        expect((await orderOf(order.id)).delivery.status).toBe('pending');
        const cancelled = (await json(await act(order.id, 'cancel', {}, owner))).data;
        expect((await json(await harness.request('POST', `${base()}/orders/${order.id}/cancel`, owner, { expectedVersion: cancelled.version }))).data.status).toBe('cancelled');
        expect((await act(order.id, 'request', { allowUnpaid: true }, owner)).status).toBe(409);
    });

    it('el cliente paga en línea su despacho, con el total del servidor', async () => {
        const order = await placeOrder();
        const pay = () => publicPost(`/orders/${order.trackingToken}/payment-link`, {});
        expect((await pay()).status).toBe(412);
        await harness.client`INSERT INTO resto_mercadopago_accounts (account_id, mp_access_token) VALUES (${owner.accountId}, 'token-mp')`;
        expect((await json(await harness.request('GET', `/public/orders/${order.trackingToken}`, null))).data.payment).toMatchObject({ status: 'unpaid', canPayOnline: true, checkoutUrl: null });
        const first = (await json(await pay())).data;
        expect(first.payment).toMatchObject({ checkoutAmountMinor: 13_500, checkoutUrl: expect.stringContaining('https://mp.test/') });
        expect((await json(await pay())).data.payment.checkoutUrl).toBe(first.payment.checkoutUrl);
        expect(mercadoPago.createCheckoutPreference.mock.lastCall![0]).toMatchObject({ amount: 13_500, currencyId: 'CLP' });
    });
});

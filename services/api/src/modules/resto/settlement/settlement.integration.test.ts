/**
 * Fase 5 — caja, cobros y Mercado Pago, contra PostgreSQL real y con un Mercado
 * Pago simulado. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MercadoPagoApiError } from '../../mercadopago/service.js';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { restoTimelineHandler } from '../reactions/timeline.js';
import { openSecret } from '../shared/secrets.js';
import { syncTerminalPayments } from './point.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;
const WEBHOOK_SECRET = 'secreto-de-prueba';

describe.skipIf(!databaseUrl)('SimpleResto caja y cobros (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let croissant: any;
    let tables: any[];

    const provider = {
        payments: new Map<string, Record<string, unknown>>(),
        orders: new Map<string, any>(),
        /** Cuántas veces la terminal responderá que está ocupada. */
        busy: 0,
        rejectToken: null as string | null,
        down: false,
    };
    const mercadoPago = {
        createCheckoutPreference: vi.fn(async (input: any) => {
            if (provider.down || input.accessToken === provider.rejectToken) throw new Error('invalid token');
            return { id: `pref-${input.externalReference}`, initPoint: `https://mp.test/${input.externalReference}`, sandboxInitPoint: null };
        }),
        expireCheckoutPreference: vi.fn(async () => {}),
        getPaymentById: vi.fn(async (id: string) => {
            const found = provider.payments.get(id);
            if (!found) throw new Error('not found');
            return found;
        }),
        searchPaymentsByExternalReference: vi.fn(async (ref: string) => [...provider.payments.values()].filter((item) => item.external_reference === ref)),
        listPointTerminals: vi.fn(async () => [{ id: 'NEWLAND_N950__SBX1', operating_mode: 'PDV' }, { id: 'NEWLAND_N950__SBX2', operating_mode: 'STANDALONE' }]),
        setPointTerminalMode: vi.fn(async () => {}),
        createPointOrder: vi.fn(async (input: any) => {
            if (provider.busy > 0) { provider.busy -= 1; throw new MercadoPagoApiError('already_queued_order_on_terminal', 409); }
            const order = { id: `ORD${provider.orders.size + 1}`, status: 'created', external_reference: input.externalReference, transactions: { payments: [{ id: `PAY${provider.orders.size + 1}`, amount: input.amount }] } };
            provider.orders.set(order.id, order);
            return order;
        }),
        getPointOrder: vi.fn(async (id: string) => provider.orders.get(id)),
        cancelPointOrder: vi.fn(async (id: string) => {
            const order = provider.orders.get(id);
            if (order.status === 'created') order.status = 'canceled';
            else if (order.status !== 'at_terminal') throw new MercadoPagoApiError('cannot_cancel_order', 409);
        }),
        refreshToken: vi.fn(async () => ({ accessToken: 'token-renovado', publicKey: null, userId: 'vendedor', refreshToken: 'refresh-2' })),
    };

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    const post = (url: string, user: RestoTestUser | null, body: unknown = {}, key: string = randomUUID()) =>
        harness.request('POST', `${base()}${url}`, user, body, { 'idempotency-key': key });
    const till = async (user = owner) => (await json(await harness.request('GET', `${base()}/till`, user))).data;
    const tableOf = async (id: string) => (await json(await harness.request('GET', `${base()}/tables`, owner))).data.find((item: any) => item.id === id);
    const orderOf = async (id: string) => (await json(await harness.request('GET', `${base()}/orders`, owner))).data.find((item: any) => item.id === id);

    let ip = 0;
    /** Un pedido de `quantity` croissants de $2.500, servido o no. */
    async function placeOrder(table: any, quantity = 1, served = true) {
        ip += 1;
        const placed = (await json(await harness.request('POST', `/public/tables/${table.publicToken}/orders`, null,
            { items: [{ productId: croissant.id, quantity }] },
            { 'idempotency-key': randomUUID(), 'x-forwarded-for': `10.1.${Math.floor(ip / 250)}.${ip % 250}` }))).data;
        let order = (await json(await harness.request('GET', `${base()}/orders`, owner))).data.find((item: any) => item.number === placed.number);
        if (served) order = (await json(await post(`/orders/${order.id}/serve`, staff, { expectedVersion: order.version }))).data;
        return { ...order, trackingToken: placed.trackingToken };
    }

    function webhook(paymentId: string, providerId: string, secret = WEBHOOK_SECRET) {
        const ts = String(Date.now());
        const v1 = createHmac('sha256', secret).update(`id:${providerId};request-id:req-1;ts:${ts};`).digest('hex');
        return harness.request('POST', `/public/mercadopago/webhook?payment=${paymentId}&type=payment&data.id=${providerId}`, null, {}, {
            'x-signature': `ts=${ts},v1=${v1}`,
            'x-request-id': 'req-1',
        });
    }
    const approve = (paymentId: string, amount: number, patch: Record<string, unknown> = {}) => {
        const id = String(Math.floor(Math.random() * 1e12));
        provider.payments.set(id, { id, status: 'approved', external_reference: paymentId, transaction_amount: amount, currency_id: 'CLP', ...patch });
        return id;
    };

    beforeAll(async () => {
        vi.stubEnv('MERCADO_PAGO_WEBHOOK_SECRET', WEBHOOK_SECRET);
        vi.stubEnv('API_BASE_URL', 'https://api.ejemplo.test');
        vi.stubEnv('RESTO_APP_URL', 'https://resto.ejemplo.test');
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { mercadoPago: mercadoPago as any });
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
            name: 'Café Caja', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago',
        }))).data;
        const settings = { flags: { catalog: true, ordering: true, settlement: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        croissant = (await json(await harness.request('POST', `${base()}/products`, owner, { name: 'Croissant', amountMinor: 2500, publish: true }))).data;
        tables = (await json(await harness.request('POST', `${base()}/tables/batch`, owner, { prefix: 'Mesa', from: 1, count: 12 }))).data;
    }, 30_000);

    beforeEach(() => {
        provider.busy = 0;
        provider.rejectToken = null;
        provider.down = false;
    });

    afterAll(async () => {
        vi.unstubAllEnvs();
        await harness?.close();
    });

    it('no cobra con la caja cerrada, y solo permite una caja abierta', async () => {
        const order = await placeOrder(tables[0]);
        const closed = await post('/payments', staff, { orderIds: [order.id], method: 'cash' });
        expect(closed.status).toBe(412);
        expect((await json(closed)).error.details.reason).toBe('shift_closed');

        const attempts = await Promise.all([
            post('/shifts/open', staff, { openingFloatMinor: 20_000 }),
            post('/shifts/open', owner, { openingFloatMinor: 50_000 }),
        ]);
        expect(attempts.map((res) => res.status).sort()).toEqual([201, 409]);
        expect((await till()).shift.status).toBe('open');
        const foreign = await harness.request('GET', `${base()}/till`, outsider);
        expect(foreign.status).toBe(404);
        const noKey = await harness.request('POST', `${base()}/payments`, staff, { orderIds: [order.id], method: 'cash' });
        expect(noKey.status).toBe(400);
    });

    it('cobra la cuenta completa de una mesa en efectivo, con vuelto, y luego la libera', async () => {
        const table = tables[1];
        const first = await placeOrder(table, 2);
        const second = await placeOrder(table, 1, false);
        expect(await tableOf(table.id)).toMatchObject({ state: 'new_order', unpaidTotalMinor: 7500 });
        await post(`/orders/${second.id}/serve`, staff, { expectedVersion: second.version });
        expect(await tableOf(table.id)).toMatchObject({ state: 'to_collect' });

        const early = await post(`/tables/${table.id}/close`, staff);
        expect(early.status).toBe(412);
        expect((await json(early)).error.details).toMatchObject({ reason: 'unpaid', unpaidTotalMinor: 7500 });

        const short = await post('/payments', staff, { orderIds: [first.id, second.id], method: 'cash', receivedMinor: 7000 });
        expect(short.status).toBe(400);

        const before = (await till()).shift;
        const key = randomUUID();
        // Un monto inventado por el navegador se ignora.
        const body = { orderIds: [second.id, first.id], method: 'cash', receivedMinor: 10_000, amountMinor: 1 };
        const paid = await post('/payments', staff, body, key);
        expect(paid.status).toBe(201);
        const payment = (await json(paid)).data;
        expect(payment).toMatchObject({ status: 'captured', method: 'cash', amountMinor: 7500, changeMinor: 2500, tableName: table.name });
        expect(payment.orders).toHaveLength(2);

        const retry = await post('/payments', staff, body, key);
        expect(retry.headers.get('Idempotent-Replayed')).toBe('true');
        const again = await post('/payments', staff, body);
        expect(again.status).toBe(409);

        const after = (await till()).shift;
        expect(after.byMethod.cash - before.byMethod.cash).toBe(7500);
        expect(after.expectedCashMinor - before.expectedCashMinor).toBe(7500);
        expect(await tableOf(table.id)).toMatchObject({ state: 'paid', unpaidTotalMinor: 0 });
        expect((await post(`/tables/${table.id}/close`, staff)).status).toBe(200);
        expect(await tableOf(table.id)).toMatchObject({ state: 'free' });
    });

    it('dos cajeros a la vez no cobran dos veces el mismo pedido', async () => {
        const order = await placeOrder(tables[2]);
        const results = await Promise.all([
            post('/payments', staff, { orderIds: [order.id], method: 'cash' }),
            post('/payments', owner, { orderIds: [order.id], method: 'card_manual' }),
        ]);
        expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    });

    it('solo quien administra puede cerrar sin cobrar o anular un cobro', async () => {
        const lost = await placeOrder(tables[3]);
        const body = { expectedVersion: lost.version, allowUnpaid: true };
        expect((await post(`/orders/${lost.id}/close`, staff, body)).status).toBe(403);
        expect((await post(`/orders/${lost.id}/close`, owner, body)).status).toBe(200);

        const order = await placeOrder(tables[3], 1, false);
        const before = (await till()).shift;
        const payment = (await json(await post('/payments', staff, { orderIds: [order.id], method: 'cash' }))).data;
        const cancelPaid = await post(`/orders/${order.id}/cancel`, owner, { expectedVersion: order.version });
        expect(cancelPaid.status).toBe(409);
        expect((await post(`/payments/${payment.id}/refund`, staff)).status).toBe(403);

        const refund = await json(await post(`/payments/${payment.id}/refund`, owner, { reason: 'Medio equivocado' }));
        expect(refund.data).toMatchObject({ status: 'refunded', refundReason: 'Medio equivocado' });
        const after = (await till()).shift;
        expect(after.expectedCashMinor).toBe(before.expectedCashMinor);
        expect(after.salesMinor).toBe(before.salesMinor);
        expect(after.paymentCount).toBe(before.paymentCount);
        expect((await orderOf(order.id)).paidAt).toBeNull();
        expect((await post('/payments', staff, { orderIds: [order.id], method: 'card_manual' })).status).toBe(201);
    });

    it('sin cuenta conectada no ofrece Mercado Pago', async () => {
        const order = await placeOrder(tables[4]);
        const res = await post('/payments/link', staff, { orderIds: [order.id] });
        expect(res.status).toBe(412);
        expect((await json(res)).error.details.reason).toBe('mercadopago_not_connected');
        await harness.client`INSERT INTO resto_mercadopago_accounts (account_id, mp_access_token, mp_refresh_token, mp_user_id) VALUES (${owner.accountId}, 'token-secreto', 'refresh-secreto', 'vendedor')`;
        const state = await till();
        expect(state.mercadoPagoConnected).toBe(true);
        expect(JSON.stringify(state)).not.toContain('secreto');
    });

    it('cobra con un enlace de Mercado Pago y la notificación firmada lo confirma una sola vez', async () => {
        const table = tables[5];
        const order = await placeOrder(table, 3);
        const created = await json(await post('/payments/link', staff, { orderIds: [order.id] }));
        const link = created.data;
        expect(link).toMatchObject({ status: 'pending', amountMinor: 7500, checkoutUrl: `https://mp.test/${link.id}` });
        expect(mercadoPago.createCheckoutPreference).toHaveBeenLastCalledWith(expect.objectContaining({
            amount: 7500,
            currencyId: 'CLP',
            accessToken: 'token-secreto',
            externalReference: link.id,
            notificationUrl: `https://api.ejemplo.test/api/resto/v1/public/mercadopago/webhook?payment=${link.id}`,
        }));
        const reused = await json(await post('/payments/link', staff, { orderIds: [order.id] }));
        expect(reused.data.id).toBe(link.id);

        const seen = (await json(await harness.request('GET', `/public/orders/${order.trackingToken}`, null))).data;
        expect(seen.payment).toMatchObject({ status: 'unpaid', checkoutUrl: link.checkoutUrl, checkoutAmountMinor: 7500 });

        const providerId = approve(link.id, 7500);
        expect((await webhook(link.id, providerId, 'otro-secreto')).status).toBe(401);
        expect((await orderOf(order.id)).paidAt).toBeNull();
        expect((await webhook(link.id, providerId)).status).toBe(200);
        expect((await webhook(link.id, providerId)).status).toBe(200);
        expect(await tableOf(table.id)).toMatchObject({ state: 'paid' });
        const paid = (await json(await harness.request('GET', `/public/orders/${order.trackingToken}`, null))).data;
        expect(paid.payment).toEqual({ status: 'paid', checkoutUrl: null, checkoutAmountMinor: null, canPayOnline: false });
        const events = await harness.client`SELECT event_id FROM platform_outbox WHERE type = 'payment.captured' AND aggregate_id = ${link.id}`;
        expect(events).toHaveLength(1);

        // No se finge una devolución: se hace en Mercado Pago y llega por la notificación.
        expect((await post(`/payments/${link.id}/refund`, owner)).status).toBe(409);
        provider.payments.get(providerId)!.status = 'refunded';
        expect((await webhook(link.id, providerId)).status).toBe(200);
        expect((await orderOf(order.id)).paidAt).toBeNull();
    });

    it('ignora montos distintos o pagos de otra cuenta, y un rechazo deja el enlace vivo', async () => {
        const order = await placeOrder(tables[6]);
        const link = (await json(await post('/payments/link', staff, { orderIds: [order.id] }))).data;
        await webhook(link.id, approve(link.id, 100));
        await webhook(link.id, approve(randomUUID(), 2500));
        await webhook(link.id, approve(link.id, 2500, { currency_id: 'ARS' }));
        await webhook(link.id, approve(link.id, 2500, { status: 'rejected' }));
        expect((await orderOf(order.id)).paidAt).toBeNull();
        expect((await till()).payments.find((item: any) => item.id === link.id)).toMatchObject({ status: 'pending' });
    });

    it('si ya pagaron el enlace, el efectivo se rechaza aunque la notificación no llegara', async () => {
        const order = await placeOrder(tables[7]);
        const link = (await json(await post('/payments/link', staff, { orderIds: [order.id] }))).data;
        approve(link.id, 2500);
        const cash = await post('/payments', staff, { orderIds: [order.id], method: 'cash' });
        expect(cash.status).toBe(409);
        expect((await json(cash)).error.details.reason).toBe('already_paid');
        expect((await json(await post(`/payments/${link.id}/sync`, staff))).data).toMatchObject({ status: 'captured', needsReview: false });
    });

    it('cobrar en efectivo vence el enlace; si aun así lo pagan, queda para revisar', async () => {
        const order = await placeOrder(tables[8]);
        const link = (await json(await post('/payments/link', staff, { orderIds: [order.id] }))).data;
        expect((await post('/payments', staff, { orderIds: [order.id], method: 'cash' })).status).toBe(201);
        await vi.waitFor(() => expect(mercadoPago.expireCheckoutPreference).toHaveBeenCalledWith(`pref-${link.id}`, expect.anything()));

        const providerId = approve(link.id, 2500);
        await webhook(link.id, providerId);
        const late = (await till()).payments.find((item: any) => item.id === link.id);
        expect(late).toMatchObject({ status: 'captured', needsReview: true });
        // Al devolver el duplicado, el pedido sigue pagado por el efectivo.
        provider.payments.get(providerId)!.status = 'refunded';
        await webhook(link.id, providerId);
        expect((await orderOf(order.id)).paidAt).not.toBeNull();
    });

    it('renueva el token vencido y avisa si Mercado Pago no responde', async () => {
        const order = await placeOrder(tables[9]);
        provider.rejectToken = 'token-secreto';
        const renewed = await json(await post('/payments/link', staff, { orderIds: [order.id] }));
        expect(renewed.data.status).toBe('pending');
        const [account] = await harness.client`SELECT mp_access_token, mp_refresh_token FROM resto_mercadopago_accounts`;
        // Cifrados en la base, y utilizables al leerlos.
        expect(account.mp_access_token).not.toContain('token-renovado');
        expect(openSecret(account.mp_access_token)).toBe('token-renovado');
        expect(openSecret(account.mp_refresh_token)).toBe('refresh-2');

        const other = await placeOrder(tables[10]);
        provider.down = true;
        const failed = await post('/payments/link', staff, { orderIds: [other.id] });
        expect(failed.status).toBe(409);
        expect((await json(failed)).error.details.reason).toBe('mercadopago_unavailable');
        // La caja sigue funcionando.
        expect((await post('/payments', staff, { orderIds: [other.id], method: 'cash' })).status).toBe(201);
    });

    it('registra entradas y retiros, cuadra la caja al cerrar y guarda el historial', async () => {
        const start = (await till()).shift;
        expect((await post('/cash-movements', staff, { kind: 'in', amountMinor: 5000, reason: 'Sencillo' })).status).toBe(201);
        const too = await post('/cash-movements', staff, { kind: 'out', amountMinor: 99_000_000, reason: 'Retiro' });
        expect(too.status).toBe(400);
        await post('/cash-movements', staff, { kind: 'out', amountMinor: 3000, reason: 'Hielo' });

        const expected = start.expectedCashMinor + 2000;
        const closed = await json(await post(`/shifts/${start.id}/close`, staff, { countedCashMinor: expected - 500, note: 'Faltó sencillo' }));
        expect(closed.data).toMatchObject({ status: 'closed', expectedCashMinor: expected, differenceMinor: -500, closingNote: 'Faltó sencillo' });
        expect((await post(`/shifts/${start.id}/close`, staff, { countedCashMinor: 0 })).status).toBe(409);
        expect((await till()).shift).toBeNull();
        expect((await harness.request('GET', `${base()}/shifts`, staff)).status).toBe(403);
        const history = await json(await harness.request('GET', `${base()}/shifts`, owner));
        expect(history.data).toHaveLength(1);
    });

    it('un pago de Mercado Pago con la caja cerrada también queda registrado', async () => {
        const order = await placeOrder(tables[11]);
        const link = (await json(await post('/payments/link', staff, { orderIds: [order.id] }))).data;
        await webhook(link.id, approve(link.id, 2500));
        expect((await till()).payments.find((item: any) => item.id === link.id)).toMatchObject({ status: 'captured' });
    });

    it('cobra en una terminal Point, espera si está ocupada y confirma con la orden leída', async () => {
        const terminals = await json(await harness.request('GET', `${base()}/point/terminals`, staff));
        expect(terminals.data).toEqual([{ id: 'NEWLAND_N950__SBX1', label: 'SBX1', ready: true }, { id: 'NEWLAND_N950__SBX2', label: 'SBX2', ready: false }]);
        expect((await post('/point/terminals/activate', staff, { terminalId: 'NEWLAND_N950__SBX2' })).status).toBe(403);
        expect((await json(await post('/point/terminals/activate', owner, { terminalId: 'NEWLAND_N950__SBX2' }))).data[1].ready).toBe(true);
        expect((await post('/point/terminals/activate', owner, { terminalId: 'OTRA' })).status).toBe(404);

        const order = await placeOrder(tables[11]);
        provider.busy = 1;
        const charge = (await json(await post('/payments/terminal', staff, { orderIds: [order.id], tipMinor: 250, terminalId: 'NEWLAND_N950__SBX1' }))).data;
        expect(charge).toMatchObject({ status: 'pending', terminalId: 'NEWLAND_N950__SBX1', checkoutUrl: null });
        expect(mercadoPago.createPointOrder.mock.calls.at(-1)![0]).toMatchObject({ amount: '2750', externalReference: charge.id });
        const sent = [...provider.orders.values()].at(-1);
        expect((await json(await post(`/payments/${charge.id}/sync`, staff))).data.status).toBe('pending');
        sent.status = 'processed';
        // Firmada en minúsculas, como lo hace Mercado Pago con ids que llevan letras.
        const ts = String(Date.now());
        const v1 = createHmac('sha256', WEBHOOK_SECRET).update(`id:${sent.id.toLowerCase()};request-id:req-2;ts:${ts};`).digest('hex');
        const notify = (signature: string) => harness.request('POST', `/public/mercadopago/webhook?type=order&data.id=${sent.id}`, null, {}, { 'x-signature': `ts=${ts},v1=${signature}`, 'x-request-id': 'req-2' });
        expect((await notify('0'.repeat(64))).status).toBe(401);
        expect((await notify(v1)).status).toBe(200);
        expect((await json(await post(`/payments/${charge.id}/sync`, staff))).data).toMatchObject({ status: 'captured', amountMinor: 2500, tipMinor: 250 });
    });

    it('cancela el cobro de la terminal, y si el cliente ya pagó lo registra', async () => {
        const order = await placeOrder(tables[11]);
        const start = async () => (await json(await post('/payments/terminal', staff, { orderIds: [order.id], terminalId: 'NEWLAND_N950__SBX1' }))).data;
        const last = () => [...provider.orders.values()].at(-1);
        const first = await start();
        expect((await json(await post(`/payments/${first.id}/cancel`, staff))).data.status).toBe('cancelled');
        const second = await start();
        last().status = 'at_terminal';
        expect((await json(await post(`/payments/${second.id}/cancel`, staff))).data.status).toBe('pending');
        last().status = 'processed';
        last().transactions.payments[0].amount = '1';
        await syncTerminalPayments(harness.db, mercadoPago as any);
        expect((await orderOf(order.id)).paidAt).toBeNull();
        last().transactions.payments[0].amount = '2500';
        expect((await json(await post(`/payments/${second.id}/cancel`, staff))).data.status).toBe('captured');
        expect((await orderOf(order.id)).paidAt).not.toBeNull();

        // Pagado con la caja cerrada y sin aviso: lo encuentra la revisión periódica.
        const quiet = await placeOrder(tables[11]);
        const third = (await json(await post('/payments/terminal', staff, { orderIds: [quiet.id], terminalId: 'NEWLAND_N950__SBX1' }))).data;
        last().status = 'processed';
        expect(await syncTerminalPayments(harness.db, mercadoPago as any)).toBe(true);
        expect((await till()).payments.find((item: any) => item.id === third.id)).toMatchObject({ status: 'captured' });

        const other = await placeOrder(tables[11]);
        provider.busy = 3;
        const busy = await post('/payments/terminal', staff, { orderIds: [other.id], terminalId: 'NEWLAND_N950__SBX1' });
        expect((await json(busy)).error.details.reason).toBe('terminal_busy');
        expect((await post('/payments/terminal', outsider, { orderIds: [other.id], terminalId: 'x' })).status).toBe(404);
    });

    it('lleva cobros y devoluciones al timeline del Core', async () => {
        await publishOutboxBatch(harness.db, [restoTimelineHandler], { batchSize: 500 });
        const rows = await harness.client`SELECT type, count(*)::int AS total FROM timeline_events WHERE subject_kind = 'resto_payment' GROUP BY type ORDER BY type`;
        const captured = await harness.client`SELECT count(*)::int AS total FROM platform_outbox WHERE type = 'payment.captured'`;
        expect(rows.find((row) => row.type === 'payment.paid')?.total).toBe(captured[0].total);
        expect(rows.find((row) => row.type === 'payment.refunded')?.total).toBeGreaterThan(0);
    });
});

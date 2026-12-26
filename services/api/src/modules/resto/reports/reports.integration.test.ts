/**
 * Fase 7 — reportes, horarios y plan, contra PostgreSQL real.
 * Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RestoSubscriptionRecord } from '../billing/service.js';
import { resolveRestoActor } from '../tenant/service.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { getMonthInsights } from './month.js';
import { getSalesReport } from './service.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto administración (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let row: any;
    let cafe: any;
    let torta: any;
    let number = 0;
    let subscription: RestoSubscriptionRecord | null = null;

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;

    /** Pedido pagado (o anulado) en una fecha exacta. */
    async function sale(paidAt: string, lines: Array<[any, number]>, options: { fee?: number; method?: string; prepMinutes?: number; refunded?: boolean; cancelled?: boolean } = {}) {
        const { fee = 0, method = 'cash', prepMinutes, refunded = false, cancelled = false } = options;
        number += 1;
        const subtotal = lines.reduce((sum, [product, quantity]) => sum + product.price * quantity, 0);
        const total = subtotal + fee;
        const at = paidAt;
        const accepted = prepMinutes === undefined ? null : new Date(Date.parse(at) - (prepMinutes + 10) * 60_000).toISOString();
        const ready = accepted && new Date(Date.parse(accepted) + prepMinutes! * 60_000).toISOString();
        const [order] = await harness.client`
            INSERT INTO resto_orders (account_id, location_id, number, channel, status, tracking_token, currency, prices_include_tax, subtotal_minor, tax_minor, delivery_fee_minor, total_minor, item_count, placed_at, accepted_at, ready_at, paid_at)
            VALUES (${owner.accountId}, ${location.id}, ${number}, ${fee ? 'delivery' : 'table'}, ${cancelled ? 'cancelled' : 'served'}, ${randomUUID().slice(0, 30)}, 'CLP', true, ${subtotal}, 0, ${fee}, ${total}, 1, ${at}, ${accepted}, ${ready}, ${refunded || cancelled ? null : at})
            RETURNING id`;
        for (const [product, quantity] of lines) {
            await harness.client`INSERT INTO resto_order_items (order_id, product_id, name, base_price_minor, unit_price_minor, quantity, line_total_minor)
                VALUES (${order.id}, ${product.id}, ${product.name}, ${product.price}, ${product.price}, ${quantity}, ${product.price * quantity})`;
        }
        if (cancelled) return;
        const [payment] = await harness.client`INSERT INTO resto_payments (account_id, location_id, method, status, amount_minor, currency, captured_at)
            VALUES (${owner.accountId}, ${location.id}, ${method}, ${refunded ? 'refunded' : 'captured'}, ${total}, 'CLP', ${at}) RETURNING id`;
        await harness.client`INSERT INTO resto_payment_orders (payment_id, order_id, amount_minor) VALUES (${payment.id}, ${order.id}, ${total})`;
    }

    const report = async (from: string, to: string, now: string) =>
        getSalesReport(harness.db, await resolveRestoActor(harness.db, owner.userId), row, { from, to }, new Date(now));

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { loadSubscription: async () => subscription });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, {
            name: 'Café Reportes', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago',
        }))).data;
        const settings = { publicMenu: true, flags: { catalog: true, ordering: true, settlement: true, public_menu: true } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        const product = async (name: string, amountMinor: number) =>
            ({ ...(await json(await harness.request('POST', `${base()}/products`, owner, { name, amountMinor, publish: true }))).data, name, price: amountMinor });
        cafe = await product('Café', 2000);
        torta = await product('Torta', 5000);
        row = { ...location, accountId: owner.accountId };

        // Diciembre en Santiago es UTC-3: las 23:30 del 10 ya son el 11 en UTC.
        await sale('2026-12-10T23:30:00-03:00', [[cafe, 3]]);
        await sale('2026-12-11T00:10:00-03:00', [[cafe, 1]], { prepMinutes: 5 });
        await sale('2026-12-11T13:20:00-03:00', [[cafe, 2], [torta, 1]], { method: 'card_manual', prepMinutes: 15 });
        await sale('2026-12-11T13:50:00-03:00', [[torta, 1]], { fee: 3000, method: 'mercadopago' });
        await sale('2026-12-11T14:00:00-03:00', [[torta, 4]], { refunded: true });
        await sale('2026-12-11T15:00:00-03:00', [[torta, 9]], { cancelled: true, prepMinutes: 90 });
        await sale('2026-12-11T20:00:00-03:00', [[cafe, 1]]);
    }, 30_000);

    afterAll(async () => {
        await harness?.close();
    });

    it('resume un día en la hora del local, sin anulados', async () => {
        const day = await report('2026-12-11', '2026-12-11', '2026-12-15T12:00:00-03:00');
        expect(day.sales).toEqual({ totalMinor: 21_000, paymentCount: 4, averageMinor: 5250, deliveryFeeMinor: 3000, discountMinor: 0 });
        expect(day.previous).toEqual({ from: '2026-12-10', to: '2026-12-10', totalMinor: 6000, partial: false });
        expect(day.granularity).toBe('hour');
        expect(day.series).toEqual([
            { key: '00', totalMinor: 2000, count: 1 },
            { key: '13', totalMinor: 17_000, count: 2 },
            { key: '20', totalMinor: 2000, count: 1 },
        ]);
        expect(day.byMethod.map(({ method, totalMinor }) => [method, totalMinor]).sort()).toEqual([['card_manual', 9000], ['cash', 4000], ['mercadopago', 8000]]);
        expect(day.byChannel).toEqual([{ channel: 'delivery', totalMinor: 8000, count: 1 }, { channel: 'table', totalMinor: 13_000, count: 3 }]);
        expect(day.topProducts).toEqual([{ name: 'Café', quantity: 4, totalMinor: 8000 }, { name: 'Torta', quantity: 2, totalMinor: 10_000 }]);
        expect(day.preparation).toEqual({ averageSeconds: 600, orderCount: 2 });
        expect(day.orders).toEqual({ received: 6, cancelled: 1 });
    });

    it('agrupa varios días por fecha', async () => {
        const range = await report('2026-12-10', '2026-12-11', '2026-12-15T12:00:00-03:00');
        expect(range.granularity).toBe('day');
        expect(range.series.map(({ key, totalMinor }) => [key, totalMinor])).toEqual([['2026-12-10', 6000], ['2026-12-11', 21_000]]);
        expect(range.previous).toMatchObject({ from: '2026-12-08', to: '2026-12-09', totalMinor: 0 });
    });

    it('compara un día en curso con el anterior hasta la misma hora', async () => {
        const morning = await report('2026-12-12', '2026-12-12', '2026-12-12T13:30:00-03:00');
        expect(morning.previous).toMatchObject({ partial: true, totalMinor: 11_000 });
        const empty = morning.sales;
        expect(empty).toEqual({ totalMinor: 0, paymentCount: 0, averageMinor: null, deliveryFeeMinor: 0, discountMinor: 0 });
        expect(morning.preparation).toEqual({ averageSeconds: null, orderCount: 0 });
    });

    it('el mes suma lo mismo que el reporte de esos días', async () => {
        const now = '2026-12-15T12:00:00-03:00';
        const actor = await resolveRestoActor(harness.db, owner.userId);
        const { totals } = await getMonthInsights(harness.db, actor, row, new Date(now));
        const { sales } = await report('2026-12-01', '2026-12-15', now);
        expect(totals).toMatchObject({ sales: sales.totalMinor, payments: sales.paymentCount, average: sales.averageMinor });
        expect((await harness.request('GET', `${base()}/reports/month`, owner)).status).toBe(200);
        expect((await harness.request('GET', `${base()}/reports/month`, staff)).status).toBe(403);
        expect((await harness.request('GET', `${base()}/reports/month`, outsider)).status).toBe(404);
    });

    it('protege el reporte y valida las fechas', async () => {
        const get = (user: RestoTestUser | null, query = '') => harness.request('GET', `${base()}/reports/sales${query}`, user);
        expect((await get(owner)).status).toBe(200);
        expect((await get(staff)).status).toBe(403);
        expect((await get(outsider)).status).toBe(404);
        expect((await get(null)).status).toBe(401);
        for (const query of ['?from=2026-12-12&to=2026-12-11', '?from=2026-01-01&to=2026-12-11', '?from=2026-02-30&to=2026-03-01', '?from=ayer&to=hoy']) {
            expect((await get(owner, query)).status, query).toBe(400);
        }
    });

    it('publica el horario en el menú y permite quitarlo', async () => {
        const version = async () => (await json(await harness.request('GET', base(), owner))).data.version;
        const patch = async (openingHours: unknown, user = owner) => harness.request('PATCH', `${base()}/settings`, user, { expectedVersion: await version(), openingHours });
        const menuHours = async () => (await json(await harness.request('GET', `/public/menus/${location.slug}`, null))).data.location.hours;

        expect(await menuHours()).toBeNull();
        const always = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, opens: '00:00', closes: '00:00' }));
        expect((await patch(always, staff)).status).toBe(403);
        expect((await patch([{ day: 1, opens: '09:00', closes: '14:00' }, { day: 1, opens: '12:00', closes: '18:00' }])).status).toBe(400);
        expect((await json(await patch(always))).data.settings.openingHours).toHaveLength(7);
        expect(await menuHours()).toMatchObject({ open: true, closesAt: null });
        await patch(null);
        expect(await menuHours()).toBeNull();
    });

    it('muestra el plan del negocio solo a quien lo administra', async () => {
        const get = async (user: RestoTestUser) => harness.request('GET', '/plan', user);
        expect((await get(staff)).status).toBe(403);
        expect((await json(await get(owner))).data).toMatchObject({ plan: { id: 'free', priceMonthly: 0 }, launch: true, subscription: null, upgrades: [] });

        subscription = { planSlug: 'pro', planName: 'Pro', status: 'active', billingCycle: 'monthly', priceMonthly: 1000, currency: 'CLP', startedAt: new Date('2026-12-01T00:00:00Z'), expiresAt: null };
        expect((await json(await get(owner))).data).toMatchObject({ plan: { id: 'pro', name: 'Pro', priceMonthly: 1000 }, subscription: { startedAt: '2026-12-01T00:00:00.000Z', expiresAt: null } });
        subscription = { ...subscription, status: 'paused' };
        expect((await json(await get(owner))).data).toMatchObject({ plan: { id: 'free' }, subscription: null });
        vi.stubEnv('MARKETPLACE_LAUNCH_MODE', 'false');
        expect((await json(await get(owner))).data.launch).toBe(false);
        vi.unstubAllEnvs();
    });
});

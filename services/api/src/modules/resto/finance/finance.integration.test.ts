/** Fase 20 — gastos, cuenta corriente, resultado del mes y auditoría contra PostgreSQL real. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, localDate } from '../reports/service.js';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { restoStockHandler } from '../inventory/consumption.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { nextMonth } from './expenses.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

it('el mismo día del mes siguiente, o el último que exista', () => {
    expect(nextMonth('2026-12-05')).toBe('2027-01-05');
    expect(nextMonth('2027-01-31')).toBe('2027-02-28');
    expect(nextMonth('2028-01-31')).toBe('2028-02-29');
});

describe.skipIf(!databaseUrl)('SimpleResto finanzas (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let location: any;
    let product: any;
    let bread: any;
    let ana: string;
    const today = localDate('America/Santiago');
    const month = today.slice(0, 7);

    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser, body?: unknown, key: string = randomUUID()) => harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': key });
    const data = async (res: Response) => { const body = await json(res); expect(body, JSON.stringify(body)).toHaveProperty('data'); return body.data; };
    const cash = async () => (await data(await call('GET', '/till', owner))).shift.expectedCashMinor;
    const sell = async (quantity: number) => data(await call('POST', '/orders', owner, { channel: 'counter', items: [{ productId: product.id, quantity, optionIds: [] }] }));
    const account = async () => (await data(await call('GET', `/credit/${ana}`, owner)));
    const current = async () => { const summary = await data(await call('GET', `/finance/summary?month=${month}`, owner)); return { ...summary, now: summary.months.at(-1) }; };
    const expense = (extra: object = {}) => ({ category: 'rent', supplier: 'Inmobiliaria Sur', amountMinor: 119_000, taxMinor: 19_000, incurredOn: today, ...extra });

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Bistró', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify({
            flags: { catalog: true, ordering: true, pos: true, settlement: true, customers: true, inventory: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: true, hasKitchen: false },
            taxRateBasisPoints: 1900, pricesIncludeTax: true,
        })}::jsonb WHERE id = ${location.id}`;
        product = await data(await call('POST', '/products', owner, { name: 'Sándwich', amountMinor: 11_900, publish: true }));
        bread = await data(await call('POST', '/inventory/ingredients', owner, { name: 'Pan', unit: 'unit', onHand: 100, unitCostMinor: 1000 }));
        await data(await call('PUT', `/inventory/recipes/${product.id}`, owner, { items: [{ ingredientId: bread.id, quantity: 2 }] }));
        ana = (await data(await call('POST', '/customers', owner, { name: 'Ana Rojas', phone: '+56987654321', email: null, consent: true }))).id;
        await data(await call('POST', '/shifts/open', owner, { openingFloatMinor: 200_000 }));
    }, 30_000);
    afterAll(async () => { await harness?.close(); });

    it('un gasto queda por pagar, se paga desde la caja y se puede deshacer', async () => {
        expect((await call('POST', '/finance/expenses', staff, expense())).status).toBe(403);
        expect((await call('GET', '/finance/expenses', staff)).status).toBe(403);
        expect((await call('POST', '/finance/expenses', owner, expense({ taxMinor: 200_000 }))).status).toBe(400);
        expect((await call('POST', '/finance/expenses', owner, expense({ category: 'purchases' }))).status).toBe(400);
        const key = randomUUID();
        const first = await data(await call('POST', '/finance/expenses', owner, expense({ dueOn: addDays(today, -1), repeats: true }), key));
        expect((await data(await call('POST', '/finance/expenses', owner, expense({ dueOn: addDays(today, -1), repeats: true }), key))).id).toBe(first.id);
        const pending = await data(await call('GET', '/finance/expenses', owner));
        expect(pending).toMatchObject({ pendingMinor: 119_000, overdueMinor: 119_000, owed: [{ supplier: 'Inmobiliaria Sur', count: 1 }] });

        expect((await call('POST', `/finance/expenses/${first.id}/pay`, owner, { paidOn: addDays(today, -1), from: 'till' })).status).toBe(400);
        await data(await call('POST', `/finance/expenses/${first.id}/pay`, owner, { paidOn: today, from: 'till' }));
        expect(await cash()).toBe(81_000);
        expect((await call('POST', `/finance/expenses/${first.id}/pay`, owner, { paidOn: today, from: 'card' })).status).toBe(409);
        expect((await call('DELETE', `/finance/expenses/${first.id}`, owner)).status).toBe(409);
        // El del mes siguiente ya quedó anotado, y rehacer el pago no lo repite.
        await data(await call('POST', `/finance/expenses/${first.id}/reopen`, owner, {}));
        expect(await cash()).toBe(200_000);
        await data(await call('POST', `/finance/expenses/${first.id}/pay`, owner, { paidOn: today, from: 'transfer' }));
        const after = await data(await call('GET', '/finance/expenses', owner));
        expect(after.items).toHaveLength(1);
        expect(after.items[0]).toMatchObject({ incurredOn: nextMonth(today), repeats: true, paidOn: null });
        expect((await data(await call('GET', `/finance/expenses?month=${month}`, owner))).items).toMatchObject([{ id: first.id, paidFrom: 'transfer', repeats: false }]);
    });

    it('la caja no paga más efectivo del que tiene', async () => {
        const big = await data(await call('POST', '/finance/expenses', owner, expense({ category: 'other', supplier: 'Mueblería', amountMinor: 900_000, taxMinor: 0 })));
        expect((await call('POST', `/finance/expenses/${big.id}/pay`, owner, { paidOn: today, from: 'till' })).status).toBe(400);
        expect((await call('DELETE', `/finance/expenses/${big.id}`, owner)).status).toBe(200);
    });

    it('una compra deja su factura por pagar y no se cuenta dos veces', async () => {
        const purchase = { supplier: 'Panadería', documentNumber: 'F-1', purchasedOn: today, lines: [{ ingredientId: bread.id, name: 'Pan', unit: 'unit', quantity: 100, totalMinor: 100_000 }] };
        expect((await call('POST', '/inventory/purchases', owner, { ...purchase, payment: { totalMinor: 90_000 } })).status).toBe(400);
        await data(await call('POST', '/inventory/purchases', owner, { ...purchase, payment: { totalMinor: 119_000, dueOn: addDays(today, 30) } }));
        const bill = (await data(await call('GET', '/finance/expenses', owner))).items.find((item: any) => item.fromPurchase);
        expect(bill).toMatchObject({ category: 'purchases', amountMinor: 119_000, taxMinor: 19_000, dueOn: addDays(today, 30), paidOn: null });
        expect((await call('DELETE', `/finance/expenses/${bill.id}`, owner)).status).toBe(409);
        await data(await call('POST', `/finance/expenses/${bill.id}/pay`, owner, { paidOn: today, from: 'transfer' }));
        const { now } = await current();
        expect(now.expenses).toEqual([{ category: 'rent', totalMinor: 100_000 }]);
        expect(now.cashOutMinor).toBe(238_000);
        // Sin decir cómo se paga, queda pagada ese día.
        await data(await call('POST', '/inventory/purchases', owner, { ...purchase, documentNumber: 'F-2' }));
        expect((await data(await call('GET', `/finance/expenses?month=${month}`, owner))).items).toHaveLength(3);
    });

    it('carga a la cuenta del cliente hasta su tope y recibe abonos', async () => {
        const order = await sell(2);
        const pay = (extra: object = {}) => call('POST', '/payments', staff, { orderIds: [order.id], method: 'customer_credit', customerId: ana, ...extra });
        expect((await pay()).status).toBe(400);
        expect((await call('PUT', `/credit/${ana}`, staff, { limitMinor: 20_000 })).status).toBe(403);
        await data(await call('PUT', `/credit/${ana}`, owner, { limitMinor: 20_000 }));
        const over = await pay();
        expect(over.status).toBe(400);
        expect((await json(over)).error.details).toMatchObject({ reason: 'balance', balanceMinor: 20_000 });
        await data(await call('PUT', `/credit/${ana}`, owner, { limitMinor: 30_000 }));
        expect((await pay({ tipMinor: 1000 })).status).toBe(400);
        const before = await cash();
        const payment = await data(await pay());
        expect(await cash()).toBe(before);
        expect(await account()).toMatchObject({ balanceMinor: 23_800, availableMinor: 6200, entries: [{ kind: 'charge', orders: [order.number] }] });
        expect((await call('DELETE', `/customers/${ana}`, owner)).status).toBe(409);

        expect((await call('POST', `/credit/${ana}/payments`, staff, { amountMinor: 30_000, method: 'cash' })).status).toBe(400);
        expect(await cash()).toBe(before);
        expect((await call('POST', `/credit/${ana}/payments`, staff, { amountMinor: 3800, method: 'cash' })).status).toBe(200);
        expect(await cash()).toBe(before + 3800);
        const wrong = (await account()).entries[0];
        expect((await call('POST', `/credit/payments/${wrong.id}/void`, staff, {})).status).toBe(403);
        expect((await call('POST', `/credit/payments/${wrong.id}/void`, owner, {})).status).toBe(200);
        expect((await call('POST', `/credit/payments/${wrong.id}/void`, owner, {})).status).toBe(409);
        expect(await cash()).toBe(before);
        expect((await account()).balanceMinor).toBe(23_800);

        expect((await call('POST', `/payments/${payment.id}/refund`, owner, { reason: 'Error' })).status).toBeLessThan(300);
        expect((await account()).balanceMinor).toBe(0);
        await data(await pay());
        await data(await call('POST', `/credit/${ana}/payments`, owner, { amountMinor: 10_000, method: 'transfer' }));
        expect((await data(await call('GET', '/credit', staff)))).toMatchObject({ owedMinor: 13_800, items: [{ name: 'Ana Rojas', balanceMinor: 13_800 }] });
    });

    it('dos cobros a la vez no superan el tope', async () => {
        await data(await call('PUT', `/credit/${ana}`, owner, { limitMinor: 13_800 + 11_900 }));
        const orders = [await sell(1), await sell(1)];
        const results = await Promise.all(orders.map((order) => call('POST', '/payments', owner, { orderIds: [order.id], method: 'customer_credit', customerId: ana })));
        expect(results.map((res) => res.status).sort()).toEqual([201, 400]);
        const after = await account();
        expect(after.balanceMinor).toBe(25_700);
        // Cada cargo nombra solo su pedido.
        expect(after.entries[0].orders).toEqual([orders[results.findIndex((res) => res.status === 201)].number]);
    });

    it('el resultado cuenta la venta a cuenta y el flujo solo el dinero', async () => {
        for (let i = 0; i < 3; i += 1) await publishOutboxBatch(harness.db, [restoStockHandler], { batchSize: 200, onError: (_event, _handler, error) => { throw error; } });
        const { now, months, withoutRecipePercent } = await current();
        expect(months).toHaveLength(6);
        // Ventas pagadas: 23.800 + 11.900 a cuenta. Se hicieron 4 sándwiches: también gastó pan el que sigue sin cobrar.
        expect(now).toMatchObject({ salesMinor: 35_700, salesTaxMinor: 5700, netSalesMinor: 30_000, foodCostMinor: 8000, wasteMinor: 0, expensesMinor: 100_000, resultMinor: -78_000 });
        expect(now.cashIn).toEqual([{ source: 'credit_payments', totalMinor: 10_000 }]);
        expect(withoutRecipePercent).toBe(0);
        expect((await call('GET', '/finance/summary', staff)).status).toBe(403);
        expect((await call('GET', '/finance/summary?month=2026-13', owner)).status).toBe(400);
    });

    it('la auditoría dice quién hizo qué, por páginas y sin ver otros negocios', async () => {
        const all = await data(await call('GET', '/finance/audit', owner));
        const find = (type: string) => all.items.find((item: any) => item.type === type);
        expect(find('payment.refunded')).toMatchObject({ by: 'Prueba', subject: expect.stringMatching(/^#\d+$/), details: { reason: 'Error' } });
        expect(find('expense.deleted').subject).toBe('Mueblería');
        expect(find('credit.paid').subject).toBe('Ana Rojas');
        expect(find('cash_movement.recorded').subject).toBeTruthy();
        const orders = await data(await call('GET', '/finance/audit?group=orders', owner));
        expect(orders.items.map((item: any) => item.type)).toEqual(['payment.refunded']);
        const older = await data(await call('GET', `/finance/audit?before=${all.items[0].seq}`, owner));
        expect(older.items[0].seq).toBe(all.items[1].seq);
        expect((await call('GET', '/finance/audit', staff)).status).toBe(403);
        const outsider = await harness.createUser('owner');
        expect((await call('GET', '/finance/audit', outsider)).status).toBe(404);
    });
});

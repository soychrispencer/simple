/** Fase 12 — inventario contra PostgreSQL real, con la IA simulada. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { restoStockHandler } from './consumption.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto inventario (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let table: any;
    let sandwich: any;
    let cheeseOption: string;
    const ids: Record<string, string> = {};
    const ai = vi.fn(async (_request: any): Promise<string> => '{}');

    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser | null, body?: unknown, key: string = randomUUID()) =>
        harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': key });
    const publish = async () => { for (let i = 0; i < 3; i += 1) await publishOutboxBatch(harness.db, [restoStockHandler], { batchSize: 200 }); };
    const inventory = async (user = owner) => (await json(await call('GET', '/inventory', user))).data;
    const stockOf = async (name: string) => (await inventory()).ingredients.find((item: any) => item.name === name);
    const product = async () => (await json(await call('GET', '/catalog', owner))).data.products.find((item: any) => item.id === sandwich.id);
    async function order(quantity = 1, optionIds: string[] = []) {
        const token = table.publicToken;
        const response = await harness.request('POST', `/public/tables/${token}/orders`, null, { items: [{ productId: sandwich.id, quantity, optionIds }] }, { 'idempotency-key': randomUUID() });
        expect(response.status).toBe(201);
        const [row] = await harness.client`SELECT id, version FROM resto_orders ORDER BY number DESC LIMIT 1`;
        return row as { id: string; version: number };
    }

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS, { ai: (request) => ai(request) });
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Sanguchería', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        const settings = { flags: { catalog: true, ordering: true, inventory: true, ai: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: true, hasKitchen: false } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        sandwich = (await json(await call('POST', '/products', owner, { name: 'Sándwich', amountMinor: 5950, publish: true }))).data;
        sandwich = (await json(await call('PUT', `/products/${sandwich.id}/modifiers`, owner, { expectedVersion: sandwich.version, groups: [{ name: 'Extras', minSelect: 0, maxSelect: 1, options: [{ name: 'Queso', priceDeltaMinor: 500 }] }] }))).data;
        cheeseOption = sandwich.modifierGroups[0].options[0].id;
        [table] = (await json(await call('POST', '/tables/batch', owner, { prefix: 'Mesa', from: 1, count: 1 }))).data;
    }, 30_000);
    beforeEach(() => ai.mockReset());
    afterAll(async () => { await harness?.close(); });

    it('crea ingredientes una vez, con permisos y sin mezclar negocios', async () => {
        const pan = { name: 'Pan', unit: 'unit', onHand: 5, minimum: 2, unitCostMinor: 300 };
        const key = randomUUID();
        const first = await call('POST', '/inventory/ingredients', owner, pan, key);
        expect(first.status).toBe(201);
        ids.pan = (await json(first)).data.id;
        expect((await json(await call('POST', '/inventory/ingredients', owner, pan, key))).data.id).toBe(ids.pan);
        expect((await call('POST', '/inventory/ingredients', owner, { ...pan, name: 'PAN' })).status).toBe(409);
        expect((await call('POST', '/inventory/ingredients', staff, { name: 'Sal', unit: 'g' })).status).toBe(403);
        expect((await call('GET', '/inventory', outsider)).status).toBe(404);
        ids.queso = (await json(await call('POST', '/inventory/ingredients', owner, { name: 'Queso', unit: 'g', onHand: 1000, unitCostMinor: 8.5 }))).data.id;
        expect(await stockOf('Queso')).toMatchObject({ onHand: 1000, unitCostMinor: 8.5, valueMinor: 8500, level: 'ok' });
        // El equipo ve cantidades, no costos.
        const seen = await inventory(staff);
        expect(seen).toMatchObject({ valueMinor: null, canSeeCosts: false });
        expect(seen.ingredients[0].unitCostMinor).toBeNull();
        expect((await call('GET', '/inventory/recipes', staff)).status).toBe(403);
    });

    it('calcula costo y margen sin impuesto', async () => {
        const recipe = { items: [{ ingredientId: ids.pan, quantity: 1 }, { ingredientId: ids.queso, quantity: 20 }, { ingredientId: ids.queso, optionId: cheeseOption, quantity: 40 }] };
        expect((await call('PUT', `/inventory/recipes/${sandwich.id}`, staff, recipe)).status).toBe(403);
        expect((await call('PUT', `/inventory/recipes/${sandwich.id}`, owner, { items: [recipe.items[0], recipe.items[0]] })).status).toBe(400);
        expect((await call('PUT', `/inventory/recipes/${sandwich.id}`, owner, { items: [{ ingredientId: ids.pan, optionId: randomUUID(), quantity: 1 }] })).status).toBe(404);
        expect((await call('PUT', `/inventory/recipes/${sandwich.id}`, owner, recipe)).status).toBe(200);
        const [cost] = (await json(await call('GET', '/inventory/recipes', owner))).data;
        expect(cost).toMatchObject({ netPriceMinor: 5000, costMinor: 470, marginMinor: 4530, marginPercent: 91, options: [{ id: cheeseOption, group: 'Extras', name: 'Queso' }] });
        expect(cost.items).toHaveLength(3);
        expect((await call('POST', `/inventory/ingredients/${ids.pan}/archive`, owner, {})).status).toBe(412);
    });

    it('descuenta al vender y solo repone lo que no se alcanzó a preparar', async () => {
        const placed = await order(2, [cheeseOption]);
        await publish();
        expect((await stockOf('Pan')).onHand).toBe(3);
        expect((await stockOf('Queso')).onHand).toBe(880);
        await call('POST', `/orders/${placed.id}/cancel`, owner, { expectedVersion: placed.version, reason: 'Se arrepintió' });
        await publish();
        expect((await stockOf('Pan')).onHand).toBe(5);
        expect((await stockOf('Queso')).onHand).toBe(1000);
        const movements = (await json(await call('GET', `/inventory/ingredients/${ids.pan}/movements`, staff))).data;
        expect(movements.map((item: any) => [item.kind, item.quantity, item.balance])).toEqual([['sale_reversal', 2, 5], ['sale', -2, 3], ['count', 5, 5]]);

        const cooked = await order(1);
        const accepted = (await json(await call('POST', `/orders/${cooked.id}/accept`, owner, { expectedVersion: cooked.version }))).data;
        await call('POST', `/orders/${cooked.id}/cancel`, owner, { expectedVersion: accepted.version, reason: 'No llegó' });
        await publish();
        expect((await stockOf('Pan')).onHand).toBe(4);
        // Anulado antes de que el inventario alcanzara a verlo: no descuenta nada.
        const early = await order(1);
        await call('POST', `/orders/${early.id}/cancel`, owner, { expectedVersion: early.version, reason: 'Error' });
        await publish();
        expect((await stockOf('Pan')).onHand).toBe(4);
    });

    it('agota solo lo que no alcanza, lo repone y respeta lo que decide el equipo', async () => {
        await order(4);
        await publish();
        expect(await stockOf('Pan')).toMatchObject({ onHand: 0, level: 'out' });
        expect((await product()).available).toBe(false);
        expect((await json(await call('GET', '/inventory/recipes', owner))).data[0].soldOutByStock).toBe(true);
        await call('POST', '/inventory/counts', staff, { items: [{ ingredientId: ids.pan, counted: 1 }] });
        expect((await product()).available).toBe(true);
        expect(await stockOf('Pan')).toMatchObject({ onHand: 1, level: 'low' });

        // Agotado a mano: ingresar mercadería no lo devuelve a la venta.
        await call('POST', '/inventory/waste', staff, { ingredientId: ids.pan, quantity: 1, reason: 'Se quemó' });
        await call('PUT', `/products/${sandwich.id}/availability`, owner, { available: true });
        await call('PUT', `/products/${sandwich.id}/availability`, owner, { available: false });
        await call('POST', '/inventory/counts', owner, { items: [{ ingredientId: ids.pan, counted: 10 }] });
        expect((await product()).available).toBe(false);
        await call('PUT', `/products/${sandwich.id}/availability`, owner, { available: true });
    });

    it('ingresa una compra, promedia el costo y no repite la factura', async () => {
        const purchase = { supplier: 'Panadería Sur', documentNumber: '881', purchasedOn: '2026-12-22', lines: [
            { ingredientId: ids.pan, name: 'Pan', unit: 'unit', quantity: 10, totalMinor: 5000 },
            { ingredientId: null, name: 'Mantequilla', unit: 'g', quantity: 500, totalMinor: 4500 },
        ] };
        expect((await call('POST', '/inventory/purchases', staff, purchase)).status).toBe(403);
        expect((await call('POST', '/inventory/purchases', owner, { ...purchase, lines: [{ ...purchase.lines[0], unit: 'g' }] })).status).toBe(400);
        const created = await call('POST', '/inventory/purchases', owner, purchase);
        expect(created.status).toBe(201);
        expect((await json(created)).data).toMatchObject({ totalMinor: 9500, supplier: 'Panadería Sur' });
        expect(await stockOf('Pan')).toMatchObject({ onHand: 20, unitCostMinor: 400 });
        expect(await stockOf('Mantequilla')).toMatchObject({ onHand: 500, unitCostMinor: 9 });
        expect((await call('POST', '/inventory/purchases', owner, { ...purchase, supplier: 'PANADERÍA SUR', lines: [purchase.lines[0]] })).status).toBe(409);
        expect((await stockOf('Pan')).onHand).toBe(20);
        expect((await json(await call('GET', '/inventory/purchases', owner))).data).toHaveLength(1);
    });

    it('la IA lee la factura, pero nada cambia hasta confirmar', async () => {
        const image = { mimeType: 'image/jpeg', data: Buffer.alloc(200, 1).toString('base64') };
        ai.mockResolvedValueOnce(JSON.stringify({ supplier: 'Lácteos SpA', documentNumber: '55', date: '2026-12-21', lines: [
            { ingredient: 3, name: 'Queso gouda', unit: 'g', quantity: 5000, netTotal: 45000 },
            { ingredient: 2, name: 'Pan', unit: 'g', quantity: 100, netTotal: 100 },
            { ingredient: 99, name: 'Leche', unit: 'ml', quantity: 9000, netTotal: 9990 },
            { ingredient: null, name: 'Error', unit: 'g', quantity: -1, netTotal: 10 },
        ] }));
        const before = await stockOf('Queso');
        const proposal = (await json(await call('POST', '/inventory/purchases/read', owner, image))).data;
        // Lista alfabética: Mantequilla, Pan, Queso. Unidad distinta u orden inexistente = sin vincular.
        expect(proposal).toMatchObject({ supplier: 'Lácteos SpA', documentNumber: '55', purchasedOn: '2026-12-21' });
        expect(proposal.lines).toEqual([
            { ingredientId: ids.queso, name: 'Queso', unit: 'g', quantity: 5000, totalMinor: 45000 },
            { ingredientId: null, name: 'Pan', unit: 'g', quantity: 100, totalMinor: 100 },
            { ingredientId: null, name: 'Leche', unit: 'ml', quantity: 9000, totalMinor: 9990 },
        ]);
        expect((await stockOf('Queso')).onHand).toBe(before.onHand);
        await call('POST', '/inventory/purchases', owner, { ...proposal, lines: [proposal.lines[0]], aiEdited: true });
        const [run] = await harness.client`SELECT status, feature FROM resto_ai_runs`;
        expect(run).toEqual({ status: 'edited', feature: 'invoice' });

        // Un fallo no gasta el cupo, y el tope mensual se respeta.
        ai.mockRejectedValueOnce(new Error('caída'));
        expect((await call('POST', '/inventory/purchases/read', owner, image)).status).toBe(409);
        expect((await inventory()).ai).toEqual({ available: true, usedThisMonth: 1, monthlyLimit: 200 });
        await harness.client`UPDATE resto_locations SET settings = settings || '{"aiMonthlyLimit":1}'::jsonb WHERE id = ${location.id}`;
        expect((await json(await call('POST', '/inventory/purchases/read', owner, image))).error.details.reason).toBe('ai_limit');
        expect(ai).toHaveBeenCalledTimes(2);
        expect((await call('POST', '/inventory/purchases/read', staff, image)).status).toBe(403);
    });

    it('sugiere qué comprar según lo usado hasta ayer', async () => {
        await harness.client`UPDATE resto_stock_movements SET created_at = now() - interval '2 days' WHERE kind IN ('sale', 'sale_reversal', 'waste')`;
        const pan = await stockOf('Pan');
        const list = (await json(await call('GET', '/inventory/shopping-list?days=14', owner))).data;
        // Se usaron 6 panes (1 + 4 + 1 de merma) en dos días: 3 diarios.
        expect(list).toMatchObject({ days: 14, historyDays: 2 });
        expect(list.items.find((item: any) => item.name === 'Pan')).toMatchObject({ expected: 42, suggested: 42 + 2 - pan.onHand });
        expect((await call('GET', '/inventory/shopping-list?days=60', owner)).status).toBe(400);
    });

    it('si el local no lleva inventario, vender no descuenta', async () => {
        await harness.client`UPDATE resto_locations SET settings = jsonb_set(settings, '{capabilities,hasInventory}', 'false') WHERE id = ${location.id}`;
        const before = await stockOf('Pan');
        await order(1);
        await publish();
        expect((await stockOf('Pan')).onHand).toBe(before.onHand);
    });
});

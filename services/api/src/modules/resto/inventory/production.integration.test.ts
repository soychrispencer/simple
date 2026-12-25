/** Fase 22 — preparaciones y traslados contra PostgreSQL real. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { usesPreparation } from './preparations.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

it('detecta una preparación que se lleva a sí misma', () => {
    const items = [{ preparationId: 'masa', ingredientId: 'salsa', quantity: 1 }, { preparationId: 'salsa', ingredientId: 'tomate', quantity: 1 }];
    expect(usesPreparation(items, ['masa'], 'salsa')).toBe(true);
    expect(usesPreparation(items, ['tomate'], 'salsa')).toBe(false);
});

describe.skipIf(!databaseUrl)('SimpleResto preparaciones y traslados (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let main: any;
    let branch: any;
    let pesos: any;
    const ids: Record<string, string> = {};

    const json = (res: Response) => res.json() as Promise<any>;
    const call = (method: string, url: string, user: RestoTestUser, body?: unknown, location = main, key: string = randomUUID()) =>
        harness.request(method, `/locations/${location.id}/inventory${url}`, user, body, { 'idempotency-key': key });
    const stockOf = async (name: string, location = main) => (await json(await call('GET', '', owner, undefined, location))).data.ingredients.find((item: any) => item.name === name);
    const open = async (name: string, currency = 'CLP') => {
        const location = (await json(await harness.request('POST', '/locations', owner, { name, businessType: 'cafe', countryCode: 'CL', currency, timezone: 'America/Santiago' }))).data;
        const settings = { flags: { catalog: true, inventory: true }, capabilities: { hasTables: false, hasDelivery: false, hasInventory: true, hasKitchen: false } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        return location;
    };

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        main = await open('Centro');
        branch = await open('Playa');
        pesos = await open('Mendoza', 'USD');
        for (const [key, body] of Object.entries({
            tomate: { name: 'Tomate', unit: 'g', onHand: 5000, unitCostMinor: 2 },
            ajo: { name: 'Ajo', unit: 'g', onHand: 200, unitCostMinor: 5 },
            salsa: { name: 'Salsa', unit: 'ml' },
            pizza: { name: 'Base de pizza', unit: 'unit' },
        })) ids[key] = (await json(await call('POST', '/ingredients', owner, body))).data.id;
    }, 30_000);
    afterAll(async () => { await harness?.close(); });

    it('guarda la receta de una preparación y estima su costo', async () => {
        const recipe = { yieldQuantity: 1000, items: [{ ingredientId: ids.tomate, quantity: 1200 }, { ingredientId: ids.ajo, quantity: 20 }] };
        expect((await call('PUT', `/preparations/${ids.salsa}`, staff, recipe)).status).toBe(403);
        expect((await call('PUT', `/preparations/${ids.salsa}`, outsider, recipe)).status).toBe(404);
        expect((await call('PUT', `/preparations/${ids.salsa}`, owner, recipe)).status).toBe(200);
        // (1200 × 2 + 20 × 5) / 1000
        expect(await stockOf('Salsa')).toMatchObject({ unitCostMinor: 2.5, onHand: 0, preparation: { yieldQuantity: 1000, items: recipe.items } });
        expect((await call('PUT', `/preparations/${ids.pizza}`, owner, { yieldQuantity: 1, items: [{ ingredientId: ids.salsa, quantity: 100 }] })).status).toBe(200);
        expect((await call('PUT', `/preparations/${ids.salsa}`, owner, { yieldQuantity: 1, items: [{ ingredientId: ids.pizza, quantity: 1 }] })).status).toBe(400);
        expect((await call('PUT', `/preparations/${ids.salsa}`, owner, { yieldQuantity: 1, items: [{ ingredientId: ids.salsa, quantity: 1 }] })).status).toBe(400);
        const blocked = await call('POST', `/ingredients/${ids.tomate}/archive`, owner, {});
        expect(blocked.status).toBe(412);
        expect((await json(blocked)).error.message).toContain('Salsa');
    });

    it('producir gasta los ingredientes una sola vez y promedia el costo real', async () => {
        const key = randomUUID();
        const body = { batches: 2, produced: 1600 };
        expect((await call('POST', `/preparations/${ids.tomate}/produce`, staff, body)).status).toBe(412);
        expect((await call('POST', `/preparations/${ids.salsa}/produce`, staff, body, main, key)).status).toBe(201);
        await call('POST', `/preparations/${ids.salsa}/produce`, staff, body, main, key);
        // Rindió menos de lo esperado: 5000 / 1600.
        expect(await stockOf('Salsa')).toMatchObject({ onHand: 1600, unitCostMinor: 3.125 });
        expect((await stockOf('Tomate')).onHand).toBe(2600);
        expect((await stockOf('Ajo')).onHand).toBe(160);
        const [movement] = (await json(await call('GET', `/ingredients/${ids.tomate}/movements`, staff))).data;
        expect(movement).toMatchObject({ kind: 'production', quantity: -2400, reason: 'Salsa' });
    });

    it('la compra sugerida repone lo que se fue en preparaciones, no la preparación', async () => {
        await harness.client`UPDATE resto_stock_movements SET created_at = now() - interval '1 day' WHERE kind = 'production'`;
        const list = (await json(await call('GET', '/shopping-list?days=2', owner))).data.items;
        expect(list.map((item: any) => [item.name, item.expected])).toEqual([['Tomate', 4800]]);
    });

    it('un traslado sale al enviarlo y entra al recibirlo, con lo que faltó como merma', async () => {
        const items = [{ ingredientId: ids.salsa, quantity: 1000 }, { ingredientId: ids.ajo, quantity: 60 }];
        const send = (toLocationId: string, user = staff) => call('POST', '/transfers', user, { toLocationId, items, note: 'En la mañana' });
        expect((await send(main.id)).status).toBe(400);
        expect((await send(pesos.id)).status).toBe(412);
        expect((await send(branch.id, outsider)).status).toBe(404);
        const sent = (await json(await send(branch.id))).data;
        expect(sent).toMatchObject({ direction: 'out', otherLocation: 'Playa', status: 'sent' });
        expect(sent.lines[0]).not.toHaveProperty('unitCostMinor');
        expect((await stockOf('Salsa')).onHand).toBe(600);
        expect((await stockOf('Salsa', branch)).onHand).toBe(0);

        expect((await json(await call('GET', '/transfers', staff, undefined, branch))).data[0]).toMatchObject({ direction: 'in', otherLocation: 'Centro', note: 'En la mañana' });
        const receive = (received: number, location = branch) => call('POST', `/transfers/${sent.id}/receive`, staff, { items: [{ ingredientId: ids.salsa, received }] }, location);
        expect((await receive(900, main)).status).toBe(404);
        expect((await receive(1100)).status).toBe(400);
        const results = await Promise.all([receive(900), call('POST', `/transfers/${sent.id}/cancel`, staff, {})]);
        expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    });

    it('recibir y cancelar cuadran las existencias de ambos locales', async () => {
        const sent = (await json(await call('POST', '/transfers', staff, { toLocationId: branch.id, items: [{ ingredientId: ids.tomate, quantity: 1000 }] }))).data;
        expect((await call('POST', `/transfers/${sent.id}/receive`, staff, { items: [{ ingredientId: ids.tomate, received: 800 }] }, branch)).status).toBe(200);
        expect(await stockOf('Tomate')).toMatchObject({ onHand: 1600 });
        expect(await stockOf('Tomate', branch)).toMatchObject({ onHand: 800, unitCostMinor: 2 });
        const movements = (await json(await call('GET', `/ingredients/${ids.tomate}/movements`, staff, undefined, branch))).data;
        expect(movements.map((item: any) => [item.kind, item.quantity]).sort()).toEqual([['transfer_in', 1000], ['waste', -200]]);
        expect((await call('POST', `/transfers/${sent.id}/cancel`, staff, {})).status).toBe(409);

        const other = (await json(await call('POST', '/transfers', staff, { toLocationId: branch.id, items: [{ ingredientId: ids.tomate, quantity: 600 }] }))).data;
        expect((await stockOf('Tomate')).onHand).toBe(1000);
        expect((await call('POST', `/transfers/${other.id}/cancel`, staff, {})).status).toBe(200);
        expect((await stockOf('Tomate')).onHand).toBe(1600);
    });
});

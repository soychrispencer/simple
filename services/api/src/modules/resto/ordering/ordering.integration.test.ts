/**
 * Fase 3 — mesas, pedido desde el QR y operación del pedido, contra PostgreSQL
 * real. Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publishOutboxBatch } from '../../platform/domain/outbox.js';
import { PLATFORM_OUTBOX_HANDLERS } from '../runtime.js';
import { restoTimelineHandler } from '../reactions/timeline.js';
import { createRestoHarness, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto mesas y pedidos (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let latte: any;
    let croissant: any;
    let table: any;

    const json = (res: Response) => res.json() as Promise<any>;
    const base = () => `/locations/${location.id}`;
    const order = (token: string, body: unknown, key = randomUUID()) =>
        harness.request('POST', `/public/tables/${token}/orders`, null, body, { 'idempotency-key': key, 'x-forwarded-for': `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });

    async function setSettings(patch: Record<string, unknown>) {
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(patch)}::jsonb WHERE id = ${location.id}`;
    }

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, [
            '0240_simpleresto_foundation',
            '0241_simpleresto_catalog',
            '0242_simpleresto_public_menu',
            '0243_simpleresto_tables_orders',
            '0244_simpleresto_kitchen',
            '0245_simpleresto_settlement',
            '0246_simpleresto_delivery',
            '0247_simpleresto_sell',
        ]);
        // Tabla del Core que escribe el consumidor del timeline.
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
            name: 'Café Mesa', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago',
        }))).data;
        await setSettings({ flags: { catalog: true, ordering: true }, capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false } });

        latte = (await json(await harness.request('POST', `${base()}/products`, owner, { name: 'Latte', amountMinor: 3500, publish: true }))).data;
        latte = (await json(await harness.request('PUT', `${base()}/products/${latte.id}/modifiers`, owner, {
            expectedVersion: latte.version,
            groups: [{ name: 'Leche', minSelect: 1, maxSelect: 1, options: [{ name: 'Entera' }, { name: 'Avena', priceDeltaMinor: 600 }] }],
        }))).data;
        croissant = (await json(await harness.request('POST', `${base()}/products`, owner, { name: 'Croissant', amountMinor: 2500, publish: true }))).data;
    }, 30_000);

    afterAll(async () => {
        await harness?.close();
    });

    it('crea mesas una a una y en lote, sin repetir nombres, con QR único', async () => {
        const res = await harness.request('POST', `${base()}/tables`, owner, { name: 'Terraza', zone: 'Afuera', capacity: 4 });
        expect(res.status).toBe(201);
        table = (await json(res)).data;
        expect(table).toMatchObject({ name: 'Terraza', zone: 'Afuera', capacity: 4, state: 'free', openOrders: 0 });
        expect(table.publicToken).toMatch(/^[A-Za-z0-9_-]{24}$/);

        const dup = await harness.request('POST', `${base()}/tables`, owner, { name: 'terraza' });
        expect(dup.status).toBe(409);

        const batch = await json(await harness.request('POST', `${base()}/tables/batch`, owner, { prefix: 'Mesa', from: 1, count: 3 }));
        expect(batch.data.map((item: any) => item.name)).toEqual(['Mesa 1', 'Mesa 2', 'Mesa 3']);
        const again = await json(await harness.request('POST', `${base()}/tables/batch`, owner, { prefix: 'Mesa', from: 3, count: 2 }));
        expect(again.data.map((item: any) => item.name)).toEqual(['Mesa 4']);

        const tokens = new Set([table.publicToken, ...batch.data.map((item: any) => item.publicToken)]);
        expect(tokens.size).toBe(4);

        const forbidden = await harness.request('POST', `${base()}/tables`, staff, { name: 'Barra' });
        expect(forbidden.status).toBe(403);
        const foreign = await harness.request('GET', `${base()}/tables`, outsider);
        expect(foreign.status).toBe(404);
    });

    it('muestra la carta en la mesa solo si el local activó la atención en mesa', async () => {
        const ok = await json(await harness.request('GET', `/public/tables/${table.publicToken}`, null));
        expect(ok.data.table).toEqual({ name: 'Terraza', zone: 'Afuera' });
        expect(ok.data.menu.categories[0].products.map((item: any) => item.name)).toEqual(['Latte', 'Croissant']);

        await setSettings({ capabilities: { hasTables: false, hasDelivery: false, hasInventory: false, hasKitchen: false } });
        expect((await harness.request('GET', `/public/tables/${table.publicToken}`, null)).status).toBe(404);
        await setSettings({ capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false } });

        expect((await harness.request('GET', '/public/tables/no-existe-este-token-xx', null)).status).toBe(404);
    });

    it('calcula precios y totales en el servidor e ignora montos del cliente', async () => {
        const avena = latte.modifierGroups[0].options[1].id;
        const res = await order(table.publicToken, {
            items: [
                { productId: latte.id, quantity: 2, optionIds: [avena], note: 'Bien caliente', amountMinor: 1 },
                { productId: croissant.id, quantity: 1 },
            ],
            customerName: 'Ana',
            totalMinor: 1,
        });
        expect(res.status).toBe(201);
        const placed = (await json(res)).data;
        expect(placed).toMatchObject({
            number: 1,
            status: 'received',
            tableName: 'Terraza',
            customerName: 'Ana',
            subtotalMinor: 4100 * 2 + 2500,
            totalMinor: 10_700,
            taxMinor: Math.round((10_700 * 1900) / 11_900),
            pricesIncludeTax: true,
        });
        expect(placed.items[0]).toMatchObject({
            name: 'Latte', quantity: 2, unitPriceMinor: 4100, lineTotalMinor: 8200, note: 'Bien caliente',
            modifiers: [{ group: 'Leche', option: 'Avena', priceDeltaMinor: 600 }],
        });
        expect(placed.trackingToken).toMatch(/^[A-Za-z0-9_-]{24}$/);

        const tracked = await json(await harness.request('GET', `/public/orders/${placed.trackingToken}`, null));
        expect(tracked.data).toMatchObject({ number: 1, status: 'received' });
        // Un QR renovado no debe filtrarse por la página de seguimiento.
        expect(JSON.stringify(tracked)).not.toContain(table.publicToken);

        const events = await harness.client`SELECT type, payload FROM platform_outbox WHERE type = 'order.placed'`;
        expect(events).toHaveLength(1);
        expect(events[0].payload).toMatchObject({ number: 1, totalMinor: 10_700, channel: 'table' });
    });

    it('no duplica el pedido si el cliente reintenta con la misma clave', async () => {
        const key = randomUUID();
        const body = { items: [{ productId: croissant.id, quantity: 1 }] };
        const first = await json(await order(table.publicToken, body, key));
        const retry = await order(table.publicToken, body, key);
        expect(retry.headers.get('Idempotent-Replayed')).toBe('true');
        expect((await json(retry)).data.number).toBe(first.data.number);
        const missingKey = await harness.request('POST', `/public/tables/${table.publicToken}/orders`, null, body);
        expect(missingKey.status).toBe(400);
    });

    it('valida opciones obligatorias, productos agotados y fuera de carta', async () => {
        const noMilk = await order(table.publicToken, { items: [{ productId: latte.id, quantity: 1 }] });
        expect(noMilk.status).toBe(400);
        expect((await json(noMilk)).error.details.fieldErrors['items.0']).toMatch(/Elige leche/);

        await harness.request('PUT', `${base()}/products/${croissant.id}/availability`, owner, { available: false });
        const soldOut = await order(table.publicToken, { items: [{ productId: croissant.id, quantity: 1 }] });
        expect(soldOut.status).toBe(409);
        expect((await json(soldOut)).error.details.unavailableProductIds).toEqual([croissant.id]);
        await harness.request('PUT', `${base()}/products/${croissant.id}/availability`, owner, { available: true });

        const foreign = await order(table.publicToken, { items: [{ productId: randomUUID(), quantity: 1 }] });
        expect(foreign.status).toBe(409);
    });

    it('deriva el estado de la mesa y permite tomar, cerrar y liberar pedidos', async () => {
        let tables = (await json(await harness.request('GET', `${base()}/tables`, staff))).data;
        let terraza = tables.find((item: any) => item.id === table.id);
        expect(terraza).toMatchObject({ state: 'new_order', openOrders: 2 });

        const orders = (await json(await harness.request('GET', `${base()}/orders`, staff))).data;
        const first = orders.find((item: any) => item.number === 1);
        const accepted = await json(await harness.request('POST', `${base()}/orders/${first.id}/accept`, staff, { expectedVersion: first.version }));
        expect(accepted.data).toMatchObject({ status: 'preparing', version: first.version + 1 });

        const stale = await harness.request('POST', `${base()}/orders/${first.id}/close`, staff, { expectedVersion: first.version });
        expect(stale.status).toBe(409);
        expect((await json(stale)).error.details.order.version).toBe(first.version + 1);

        const second = orders.find((item: any) => item.number === 2);
        const staffCancel = await harness.request('POST', `${base()}/orders/${second.id}/cancel`, staff, { expectedVersion: second.version });
        expect(staffCancel.status).toBe(403);
        const cancelled = await json(await harness.request('POST', `${base()}/orders/${second.id}/cancel`, owner, { expectedVersion: second.version, reason: 'Pedido de prueba' }));
        expect(cancelled.data).toMatchObject({ status: 'cancelled', cancelReason: 'Pedido de prueba' });

        tables = (await json(await harness.request('GET', `${base()}/tables`, staff))).data;
        terraza = tables.find((item: any) => item.id === table.id);
        expect(terraza).toMatchObject({ state: 'occupied', openOrders: 1, openTotalMinor: 10_700 });

        const archive = await harness.request('POST', `${base()}/tables/${table.id}/archive`, owner, { expectedVersion: terraza.version });
        expect(archive.status).toBe(409);

        const freed = await json(await harness.request('POST', `${base()}/tables/${table.id}/close`, staff, {}));
        expect(freed.data).toMatchObject({ state: 'free', openOrders: 0 });
        const closedEvents = await harness.client`SELECT 1 FROM platform_outbox WHERE type = 'order.closed'`;
        expect(closedEvents).toHaveLength(1);
    });

    it('recorre el ciclo de cocina, permite corregir un "listo" y lo ven la mesa y el cliente', async () => {
        const placed = (await json(await order(table.publicToken, { items: [{ productId: croissant.id, quantity: 1 }] }))).data;
        const list = (await json(await harness.request('GET', `${base()}/orders`, staff))).data;
        let current = list.find((item: any) => item.number === placed.number);
        const act = async (action: string, user = staff) => {
            const res = await harness.request('POST', `${base()}/orders/${current.id}/${action}`, user, { expectedVersion: current.version });
            const body = await json(res);
            if (res.ok) current = body.data;
            return { status: res.status, body };
        };
        const tableState = async () => (await json(await harness.request('GET', `${base()}/tables`, staff))).data.find((item: any) => item.id === table.id).state;
        const tracked = async () => (await json(await harness.request('GET', `/public/orders/${placed.trackingToken}`, null))).data.status;

        expect((await act('recall')).status).toBe(409);
        expect((await act('accept', outsider)).status).toBe(404);
        expect((await act('accept')).body.data).toMatchObject({ status: 'preparing', readyAt: null });
        expect((await act('ready')).body.data).toMatchObject({ status: 'ready', readyAt: expect.any(String) });
        expect(await tableState()).toBe('ready');
        expect(await tracked()).toBe('ready');

        // Repetir la acción no cambia nada; volver atrás borra la hora de "listo".
        const version = current.version;
        expect((await act('ready')).body.data.version).toBe(version);
        expect((await act('recall')).body.data).toMatchObject({ status: 'preparing', readyAt: null });
        expect((await act('ready')).status).toBe(200);
        expect((await act('serve')).body.data).toMatchObject({ status: 'served', servedAt: expect.any(String) });
        expect(await tableState()).toBe('occupied');
        expect((await act('ready')).status).toBe(409);
        expect((await act('recall')).status).toBe(409);
        expect((await act('close')).body.data.status).toBe('closed');
        expect((await act('serve')).status).toBe(409);
        expect(await tracked()).toBe('closed');

        await publishOutboxBatch(harness.db, PLATFORM_OUTBOX_HANDLERS, { batchSize: 200 });
        const history = await harness.client`
            SELECT type, actor, person_id, payload->>'from' AS from_status, payload->>'to' AS to_status
            FROM timeline_events WHERE subject_id = ${current.id} ORDER BY occurred_at`;
        expect(history.map((row) => [row.type, row.actor, row.from_status, row.to_status])).toEqual([
            ['order.created', 'client', null, null],
            ['order.status_changed', 'team_member', 'received', 'preparing'],
            ['order.status_changed', 'team_member', 'preparing', 'ready'],
            ['order.status_changed', 'team_member', 'ready', 'preparing'],
            ['order.status_changed', 'team_member', 'preparing', 'ready'],
            ['order.status_changed', 'team_member', 'ready', 'served'],
            ['order.status_changed', 'team_member', 'served', 'closed'],
        ]);

        // Una reentrega del mismo evento no duplica el historial.
        const event: any = { id: randomUUID(), type: 'order.ready', vertical: 'resto', aggregateType: 'order', aggregateId: current.id, businessId: owner.accountId, locationId: location.id, occurredAt: new Date(), actor: { type: 'system' }, payload: { version: 9, from: 'preparing' } };
        await restoTimelineHandler.handle(event, harness.db);
        await restoTimelineHandler.handle(event, harness.db);
        const repeated = await harness.client`SELECT 1 FROM timeline_events WHERE idempotency_key = ${`resto:${event.id}`}`;
        expect(repeated).toHaveLength(1);
    });

    it('limita los pedidos sin tomar por mesa y regenera el QR', async () => {
        const body = { items: [{ productId: croissant.id, quantity: 1 }] };
        for (let i = 0; i < 5; i += 1) expect((await order(table.publicToken, body)).status).toBe(201);
        const blocked = await order(table.publicToken, body);
        expect(blocked.status).toBe(409);

        const current = (await json(await harness.request('GET', `${base()}/tables`, owner))).data.find((item: any) => item.id === table.id);
        const regenerated = await json(await harness.request('POST', `${base()}/tables/${table.id}/regenerate-qr`, owner, { expectedVersion: current.version }));
        expect(regenerated.data.publicToken).not.toBe(table.publicToken);
        expect((await harness.request('GET', `/public/tables/${table.publicToken}`, null)).status).toBe(404);
        expect((await harness.request('GET', `/public/tables/${regenerated.data.publicToken}`, null)).status).toBe(200);
    });

    it('numera pedidos simultáneos sin choques', async () => {
        const [mesa1] = (await json(await harness.request('GET', `${base()}/tables`, owner))).data.filter((item: any) => item.name === 'Mesa 1');
        const results = await Promise.all(Array.from({ length: 4 }, () => order(mesa1.publicToken, { items: [{ productId: croissant.id, quantity: 1 }] })));
        expect(results.map((res) => res.status)).toEqual([201, 201, 201, 201]);
        const numbers = await Promise.all(results.map(async (res) => (await json(res)).data.number));
        expect(new Set(numbers).size).toBe(4);
    });
});

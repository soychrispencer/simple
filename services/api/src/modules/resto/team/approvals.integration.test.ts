/**
 * Fase 21 — clave para autorizar y plano del salón, contra PostgreSQL real.
 * Se activa con `SIMPLE_TEST_DATABASE_URL`.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto autorizaciones y plano (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let outsider: RestoTestUser;
    let location: any;
    let product: any;

    const send = (method: string, url: string, user: RestoTestUser, body?: unknown, headers: Record<string, string> = {}) => harness.request(method, url, user, body, { 'idempotency-key': randomUUID(), ...headers });
    const data = async (res: Response | Promise<Response>) => {
        const body = await (await res).json() as any;
        if (!body.ok) throw new Error(JSON.stringify(body.error));
        return body.data;
    };
    const at = (path: string) => `/locations/${location.id}${path}`;
    const sell = () => data(send('POST', at('/orders'), staff, { channel: 'counter', items: [{ productId: product.id, quantity: 1 }] }));
    const cancel = (order: any, pin?: string, user = staff) => send('POST', at(`/orders/${order.id}/cancel`), user, { expectedVersion: order.version, reason: 'Error' }, pin ? { 'x-approval-pin': pin } : {});

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        outsider = await harness.createUser('owner');
        location = await data(send('POST', '/locations', owner, { name: 'Bar Prueba', businessType: 'bar', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }));
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify({
            flags: { catalog: true, ordering: true, settlement: true, pos: true },
            capabilities: { hasTables: true, hasDelivery: false, hasInventory: false, hasKitchen: false },
        })}::jsonb WHERE id = ${location.id}`;
        product = await data(send('POST', at('/products'), owner, { name: 'Café', amountMinor: 2000, publish: true }));
    }, 60_000);
    afterAll(async () => { await harness?.close(); });

    it('solo quien administra tiene clave, y no puede ser obvia', async () => {
        expect((await data(send('GET', '/context', staff))).approvals).toBe(false);
        expect((await send('PUT', '/approvals', staff, { pin: '4827' })).status).toBe(403);
        for (const pin of ['1111', '1234', '9876', '12', 'abcd']) expect((await send('PUT', '/approvals', owner, { pin })).status).toBe(400);
        expect(await data(send('PUT', '/approvals', owner, { pin: '4827' }))).toEqual({ mine: true, people: ['Prueba'] });
        expect((await data(send('GET', '/context', staff))).approvals).toBe(true);
        const [row] = await harness.client`SELECT pin_hash FROM resto_approval_pins`;
        expect(row.pin_hash).not.toContain('4827');
        const admin = await harness.createUser('owner', owner.accountId);
        expect((await send('PUT', '/approvals', admin, { pin: '4827' })).status).toBe(400);
        await send('PUT', '/approvals', outsider, { pin: '7391' });
    });

    it('la clave autoriza esa acción y queda registrado quién la dio', async () => {
        const order = await sell();
        expect((await cancel(order)).status).toBe(403);
        expect((await cancel(order, '7391')).status).toBe(403);
        expect((await data(cancel(order, '4827'))).status).toBe('cancelled');
        const audit = await data(send('GET', at('/finance/audit?group=orders'), owner));
        expect(audit.items[0]).toMatchObject({ type: 'order.cancelled', approvedBy: 'Prueba', details: { approvedBy: owner.userId } });

        const other = await sell();
        const discount = await data(send('POST', at('/orders/discount'), staff, { orderIds: [other.id], kind: 'percent', value: 10, reason: 'Demora' }, { 'x-approval-pin': '4827' }));
        expect(discount[0].discountMinor).toBe(200);
        // No abre nada más: ajustes y auditoría siguen cerrados.
        expect((await send('PUT', at('/floor'), staff, { tables: [{ id: randomUUID(), x: 0, y: 0, w: 4, h: 4, shape: 'square' }] }, { 'x-approval-pin': '4827' })).status).toBe(403);
    });

    it('cinco intentos fallidos la bloquean, aun si después aciertan', async () => {
        const order = await sell();
        await harness.client`UPDATE resto_approval_pins SET failed_count = 0 WHERE user_id = ${staff.userId}`;
        for (let i = 0; i < 5; i++) expect((await cancel(order, '5555')).status).toBe(403);
        const locked = await cancel(order, '4827');
        expect(((await locked.json()) as any).error.details.reason).toBe('pin_locked');
        // Quien administra no usa clave y no queda bloqueado.
        expect((await data(cancel(order, undefined, owner))).status).toBe('cancelled');
    });

    it('quien deja de administrar deja de autorizar', async () => {
        await harness.client`UPDATE resto_approval_pins SET locked_until = NULL WHERE user_id = ${staff.userId}`;
        await harness.client`UPDATE account_users SET role = 'agent' WHERE user_id = ${owner.userId}`;
        const order = await sell();
        expect((await cancel(order, '4827')).status).toBe(403);
        await harness.client`UPDATE account_users SET role = 'owner' WHERE user_id = ${owner.userId}`;
        expect((await data(send('DELETE', '/approvals', owner))).mine).toBe(false);
        expect((await cancel(order, '4827')).status).toBe(403);
    });

    it('guarda el plano y solo cambia las mesas que se movieron', async () => {
        const [one, two] = await data(send('POST', at('/tables/batch'), owner, { prefix: 'Mesa', from: 1, count: 2 }));
        expect(one.floor).toEqual({ x: null, y: null, w: 4, h: 4, shape: 'square' });
        const tables = [{ id: one.id, x: 0, y: 0, w: 4, h: 4, shape: 'square' }, { id: two.id, x: 6, y: 0, w: 6, h: 4, shape: 'round' }];
        await data(send('PUT', at('/floor'), owner, { tables }));
        const saved = await data(send('PUT', at('/floor'), owner, { tables: [tables[0], { ...tables[1], x: 8 }] }));
        expect(saved.map((table: any) => [table.floor.x, table.version])).toEqual([[0, 2], [8, 3]]);
        expect((await send('PUT', at('/floor'), owner, { tables: [{ ...tables[0], x: 22 }] })).status).toBe(400);
        expect((await send('PUT', at('/floor'), staff, { tables })).status).toBe(403);
        expect((await send('PUT', at('/floor'), outsider, { tables })).status).toBe(404);
    });
});

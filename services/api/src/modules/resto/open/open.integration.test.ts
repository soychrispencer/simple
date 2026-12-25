/** Fase 16 — API para integraciones y asistentes (MCP), contra PostgreSQL real. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRestoHarness, RESTO_MIGRATIONS, type RestoHarness, type RestoTestUser } from '../test-support.js';
import { MCP_VERSION } from './mcp.js';

const databaseUrl = process.env.SIMPLE_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)('SimpleResto API abierta (Postgres)', () => {
    let harness: RestoHarness;
    let owner: RestoTestUser;
    let staff: RestoTestUser;
    let location: any;
    let croissant: any;
    let full: string;
    let reader: string;
    let ip = 0;
    const json = (res: Response) => res.json() as Promise<any>;
    const panel = (method: string, url: string, user: RestoTestUser, body?: unknown) => harness.request(method, `/locations/${location.id}${url}`, user, body, { 'idempotency-key': randomUUID() });
    const open = (method: string, url: string, token: string, body?: unknown, headers: Record<string, string> = {}) => harness.request(method, `/open${url}`, null, body, { authorization: `Bearer ${token}`, 'x-forwarded-for': `10.9.0.${ip++ % 250}`, ...headers });
    const mcp = (token: string, method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}, id: number | undefined = 1) =>
        harness.request('POST', '/mcp', null, { jsonrpc: '2.0', id, method, params }, { authorization: `Bearer ${token}`, ...headers });

    beforeAll(async () => {
        harness = await createRestoHarness(databaseUrl as string, RESTO_MIGRATIONS);
        owner = await harness.createUser('owner');
        staff = await harness.createUser('agent', owner.accountId);
        location = (await json(await harness.request('POST', '/locations', owner, { name: 'Café Abierto', businessType: 'cafe', countryCode: 'CL', currency: 'CLP', timezone: 'America/Santiago' }))).data;
        const settings = { flags: { catalog: true, ordering: true, settlement: true, api: true } };
        await harness.client`UPDATE resto_locations SET settings = settings || ${JSON.stringify(settings)}::jsonb WHERE id = ${location.id}`;
        croissant = (await json(await panel('POST', '/products', owner, { name: 'Croissant', amountMinor: 2500, publish: true }))).data;
    }, 30_000);
    afterAll(async () => { await harness?.close(); });

    it('crea llaves que se muestran una vez y se guardan como huella', async () => {
        expect((await panel('POST', '/api-keys', staff, { name: 'X', scopes: [] })).status).toBe(403);
        const created = (await json(await panel('POST', '/api-keys', owner, { name: 'Todo', scopes: ['orders', 'catalog', 'sales'] }))).data;
        full = created.token;
        reader = (await json(await panel('POST', '/api-keys', owner, { name: 'Lectura', scopes: [] }))).data.token;
        expect(created.scopes).toEqual(['read', 'orders', 'catalog', 'sales']);
        const listed = JSON.stringify(await json(await panel('GET', '/api-keys', owner)));
        expect(listed).not.toContain(full);
        const rows = await harness.client`SELECT key_hash FROM resto_api_keys`;
        expect(rows.every((row) => /^[0-9a-f]{64}$/.test(row.key_hash))).toBe(true);
    });

    it('lee la carta y crea un pedido con precios del servidor, una sola vez', async () => {
        expect((await harness.request('GET', '/open/menu', null)).status).toBe(401);
        expect((await open('GET', '/menu', `srk_${'a'.repeat(43)}`)).status).toBe(401);
        const menu = (await json(await open('GET', '/menu', reader))).data;
        expect(menu.categories[0].products[0]).toMatchObject({ id: croissant.id, priceMinor: 2500, available: true });
        const input = { items: [{ productId: croissant.id, quantity: 2, unitPriceMinor: 1 }], customerName: 'Ana' };
        expect((await open('POST', '/orders', reader, input, { 'idempotency-key': randomUUID() })).status).toBe(403);
        expect((await open('POST', '/orders', full, input)).status).toBe(400);
        const key = randomUUID();
        const first = await open('POST', '/orders', full, input, { 'idempotency-key': key });
        expect(first.status).toBe(201);
        const order = (await json(first)).data;
        expect(order).toMatchObject({ status: 'received', source: 'api', channel: 'takeaway', totalMinor: 5000, dueMinor: 5000 });
        expect((await json(await open('POST', '/orders', full, input, { 'idempotency-key': key }))).data.id).toBe(order.id);
        expect((await json(await open('POST', `/orders/${order.id}/status`, full, { action: 'accept' }))).data.status).toBe('preparing');
        expect((await open('POST', `/orders/${order.id}/status`, full, { action: 'cancel' })).status).toBe(400);
        expect((await json(await open('GET', '/orders?status=preparing', reader))).data.orders).toHaveLength(1);
        expect((await open('GET', '/orders?status=nada', reader)).status).toBe(400);
        expect((await open('GET', '/sales', reader)).status).toBe(403);
        expect((await json(await open('GET', '/sales', full))).data.sales.totalMinor).toBe(0);
        expect((await json(await open('PUT', `/products/${croissant.id}/availability`, full, { available: false }))).data.available).toBe(false);
        await open('PUT', `/products/${croissant.id}/availability`, full, { available: true });
    });

    it('MCP: descubre, lista según permisos y ejecuta', async () => {
        const modern = (method: string, name?: string) => ({ 'mcp-protocol-version': MCP_VERSION, 'mcp-method': method, ...(name ? { 'mcp-name': name } : {}) });
        const found = await json(await mcp(reader, 'server/discover', {}, modern('server/discover')));
        expect(found.result.supportedVersions[0]).toBe(MCP_VERSION);
        const listed = (await json(await mcp(reader, 'tools/list', {}, modern('tools/list')))).result.tools;
        expect(listed.map((tool: any) => tool.name)).toEqual(['get_location', 'get_menu', 'list_orders', 'get_order']);
        const all = (await json(await mcp(full, 'tools/list'))).result.tools;
        const create = all.find((tool: any) => tool.name === 'create_order');
        expect(create.inputSchema).toMatchObject({ type: 'object', required: ['items'] });
        const called = (await json(await mcp(full, 'tools/call', { name: 'create_order', arguments: { items: [{ productId: croissant.id, quantity: 1 }] } }, modern('tools/call', 'create_order')))).result;
        expect(called).toMatchObject({ isError: false, structuredContent: { totalMinor: 2500 } });
        const wrong = (await json(await mcp(full, 'tools/call', { name: 'create_order', arguments: { items: [{ productId: randomUUID(), quantity: 1 }] } }))).result;
        expect(wrong.isError).toBe(true);
        expect((await json(await mcp(reader, 'tools/call', { name: 'create_order', arguments: {} }))).error.code).toBe(-32602);
    });

    it('MCP: versiones, cabeceras, origen y saludo anterior', async () => {
        expect((await json(await mcp(reader, 'initialize', { protocolVersion: '2025-06-18' }))).result.protocolVersion).toBe('2025-06-18');
        expect((await harness.request('POST', '/mcp', null, { jsonrpc: '2.0', method: 'notifications/initialized' }, { authorization: `Bearer ${reader}` })).status).toBe(202);
        const old = await mcp(reader, 'tools/list', {}, { 'mcp-protocol-version': '2020-01-01' });
        expect([old.status, (await json(old)).error.code]).toEqual([400, -32022]);
        const mismatch = await mcp(reader, 'tools/list', {}, { 'mcp-protocol-version': MCP_VERSION, 'mcp-method': 'ping' });
        expect([mismatch.status, (await json(mismatch)).error.code]).toEqual([400, -32020]);
        expect((await mcp(reader, 'nada')).status).toBe(404);
        expect((await mcp(reader, 'ping', {}, { origin: 'https://ajena.test' })).status).toBe(403);
        expect((await harness.request('GET', '/mcp', null)).status).toBe(405);
        const anonymous = await harness.request('POST', '/mcp', null, { jsonrpc: '2.0', id: 1, method: 'ping' });
        expect([anonymous.status, anonymous.headers.get('www-authenticate')]).toEqual([401, 'Bearer realm="SimpleResto"']);
    });

    it('una llave anulada, o de alguien que ya no administra, deja de servir', async () => {
        const [first] = (await json(await panel('GET', '/api-keys', owner))).data;
        expect((await panel('DELETE', `/api-keys/${first.id}`, owner)).status).toBe(200);
        expect((await open('GET', '/menu', full)).status).toBe(401);
        await harness.client`UPDATE account_users SET role = 'agent' WHERE user_id = ${owner.userId}`;
        expect((await open('GET', '/menu', reader)).status).toBe(401);
        await harness.client`UPDATE account_users SET role = 'owner' WHERE user_id = ${owner.userId}`;
        expect((await open('GET', '/menu', reader)).status).toBe(200);
    });
});

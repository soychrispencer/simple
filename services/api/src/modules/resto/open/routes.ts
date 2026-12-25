import type { Context, Hono } from 'hono';
import { rateLimit } from '../../../lib/rate-limit.js';
import { DomainError, isDomainError } from '../../platform/domain/errors.js';
import { normalizeIdempotencyKey } from '../../platform/domain/idempotency.js';
import { correlationOf, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import { authenticateApiKey, createApiKey, createApiKeySchema, listApiKeys, loadApiLocation, revokeApiKey } from './keys.js';
import { handleMcp } from './mcp.js';
import { OPERATIONS, runOperation, type OperationContext } from './operations.js';

export function registerOpenRoutes(app: Hono, { db, readActor, afterCommit }: RestoRouteKit): void {
    const base = '/locations/:locationId/api-keys';
    const read = async (c: Context) => {
        c.header('Cache-Control', 'no-store');
        const actor = await readActor(c);
        return { actor, location: await loadApiLocation(db, actor, parseUuid(c.req.param('locationId'), 'Local')) };
    };
    app.get(base, async (c) => c.json({ ok: true, data: await listApiKeys(db, (await read(c)).location) }));
    app.post(base, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await createApiKey(db, actor, location, parseBody(createApiKeySchema, await readJson(c))) }, 201);
    });
    app.delete(`${base}/:id`, async (c) => {
        await revokeApiKey(db, (await read(c)).location, parseUuid(c.req.param('id'), 'Llave'));
        return c.json({ ok: true, data: { revoked: true } });
    });

    const limit = rateLimit({ name: 'resto-api', limit: 120, windowMs: 60_000 });
    const access = async (c: Context): Promise<OperationContext> => {
        c.header('Cache-Control', 'no-store');
        return { ...await authenticateApiKey(db, c.req.header('authorization')), db, correlationId: correlationOf(c), idempotencyKey: normalizeIdempotencyKey(c.req.header('idempotency-key')), onEvents: afterCommit };
    };
    const byName = (name: string) => OPERATIONS.find((item) => item.name === name)!;
    /** Cada ruta es una operación; `input` arma sus datos con lo que venga en la dirección. */
    const route = (method: 'get' | 'post' | 'put', path: string, name: string, input: (c: Context) => Record<string, unknown> = () => ({}), status: 200 | 201 = 200) => {
        app[method](`/open${path}`, limit, async (c) => {
            const ctx = await access(c);
            if (name === 'create_order') requireIdempotencyKey(c);
            const body = method === 'get' ? {} : await readJson(c);
            if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new DomainError('validation', 'El cuerpo debe ser un objeto JSON.');
            return c.json({ ok: true, data: await runOperation(ctx, byName(name), { ...body, ...input(c) }) }, status);
        });
    };
    route('get', '/location', 'get_location');
    route('get', '/menu', 'get_menu');
    route('get', '/orders', 'list_orders', (c) => ({ status: c.req.query('status') }));
    route('get', '/orders/:orderId', 'get_order', (c) => ({ orderId: c.req.param('orderId') }));
    route('post', '/orders', 'create_order', undefined, 201);
    route('post', '/orders/:orderId/status', 'update_order', (c) => ({ orderId: c.req.param('orderId') }));
    route('put', '/products/:productId/availability', 'set_product_availability', (c) => ({ productId: c.req.param('productId') }));
    route('get', '/sales', 'get_sales', (c) => ({ from: c.req.query('from'), to: c.req.query('to') }));

    app.on(['GET', 'DELETE'], '/mcp', (c) => c.body(null, 405, { Allow: 'POST' }));
    app.post('/mcp', limit, async (c) => {
        // Una página web cualquiera no debe poder usar la llave de quien la visita.
        if (c.req.header('origin')) return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Origen no permitido.' } }, 403);
        let ctx: OperationContext;
        try {
            ctx = await access(c);
        } catch (error) {
            if (isDomainError(error) && error.code === 'unauthenticated') c.header('WWW-Authenticate', 'Bearer realm="SimpleResto"');
            throw error;
        }
        let raw: unknown;
        try {
            raw = await c.req.json();
        } catch {
            return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'El cuerpo no es JSON válido.' } }, 400);
        }
        const reply = await handleMcp(ctx, raw, (name) => c.req.header(name));
        return reply.body === null ? c.body(null, reply.status as 202) : c.json(reply.body as object, reply.status as 200);
    });
}

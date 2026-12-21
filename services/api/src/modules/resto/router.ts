import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { AppUser } from '../../lib/domain-types.js';
import { DomainError, resolveErrorResponse } from '../platform/domain/errors.js';
import { resolveCausationId, resolveCorrelationId, type CommandContext } from '../platform/domain/events.js';
import { normalizeIdempotencyKey, runIdempotentCommand } from '../platform/domain/idempotency.js';
import {
    createCategorySchema,
    createProductSchema,
    setAvailabilitySchema,
    setModifiersSchema,
    setOfferSchema,
    updateCategorySchema,
    updateProductSchema,
    versionOnlySchema,
} from './catalog/schemas.js';
import {
    archiveCategoryCommand,
    changeProductStatusCommand,
    createCategoryCommand,
    createProductCommand,
    getLocationCatalog,
    loadCatalogLocation,
    setAvailabilityCommand,
    setModifiersCommand,
    setOfferCommand,
    updateCategoryCommand,
    updateProductCommand,
} from './catalog/service.js';
import { getPublicMenu } from './public/service.js';
import { rateLimit } from '../../lib/rate-limit.js';
import { getPublicOrder, getPublicTable, placeTableOrderCommand, PUBLIC_TOKEN_RE } from './ordering/public.js';
import {
    cancelOrderSchema,
    createTableSchema,
    createTablesBatchSchema,
    orderVersionSchema,
    placeTableOrderSchema,
    tableVersionSchema,
    updateTableSchema,
} from './ordering/schemas.js';
import {
    acceptOrderCommand,
    archiveTableCommand,
    cancelOrderCommand,
    closeOrderCommand,
    closeTableCommand,
    createTableCommand,
    createTablesBatchCommand,
    listOrders,
    listTables,
    loadOrderingLocation,
    markOrderReadyCommand,
    recallOrderCommand,
    regenerateTableQrCommand,
    serveOrderCommand,
    updateTableCommand,
} from './ordering/service.js';
import { subscribeLocationEvents } from './reactions/realtime.js';
import { RESTO_FLAGS } from './shared/flags.js';
import { RESTO_PERMISSIONS } from './shared/permissions.js';
import { createLocationSchema, setCapabilitySchema, updateLocationSettingsSchema } from './tenant/schemas.js';
import {
    RESTO_VERTICAL,
    createLocationCommand,
    listLocations,
    loadLocationForActor,
    resolveRestoActor,
    setLocationCapabilityCommand,
    toLocationDto,
    updateLocationSettingsCommand,
    type RestoActor,
} from './tenant/service.js';

export type RestoRouterDeps = {
    db: any;
    authUser: (c: Context) => Promise<AppUser | null>;
    /** Avisado tras cada commit con eventos para publicar sin esperar el intervalo. */
    onEventsCommitted?: () => void;
};

const uuidSchema = z.string().uuid();

function parseUuid(value: string | undefined, label: string): string {
    const parsed = uuidSchema.safeParse(value);
    if (!parsed.success) throw new DomainError('not_found', `${label} no encontrado.`);
    return parsed.data;
}

async function readJson(c: Context): Promise<unknown> {
    try {
        return await c.req.json();
    } catch {
        throw new DomainError('validation', 'El cuerpo de la solicitud no es JSON válido.');
    }
}

function parseBody<T extends z.ZodTypeAny>(schema: T, raw: unknown): z.output<T> {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of parsed.error.issues) {
            const path = issue.path.join('.') || '_';
            if (!fieldErrors[path]) fieldErrors[path] = issue.message;
        }
        throw new DomainError('validation', parsed.error.issues[0]?.message ?? 'Datos inválidos.', { fieldErrors });
    }
    return parsed.data;
}

function commandContext(c: Context, actor: RestoActor, locationId: string | null): CommandContext {
    return {
        actor: { type: 'user', id: actor.userId },
        vertical: RESTO_VERTICAL,
        businessId: actor.businessId,
        locationId,
        correlationId: c.get('correlationId' as never) as string,
        causationId: resolveCausationId(c.req.header('x-causation-id')),
    };
}

export function createRestoRouter(deps: RestoRouterDeps) {
    const app = new Hono();

    app.use('*', async (c, next) => {
        const correlationId = resolveCorrelationId(c.req.header('x-correlation-id'));
        c.set('correlationId' as never, correlationId as never);
        c.header('X-Correlation-Id', correlationId);
        await next();
    });

    app.onError((error, c) => {
        const { status, body } = resolveErrorResponse(error);
        if (status >= 500) console.error('[resto] error no controlado', error);
        return c.json(body, status as 400);
    });

    async function requireUser(c: Context): Promise<AppUser> {
        const user = await deps.authUser(c);
        if (!user) throw new DomainError('unauthenticated', 'Inicia sesión para continuar.');
        return user;
    }

    /** Ejecuta un command con idempotencia opcional y actor bloqueado en la transacción. */
    async function runCommand<T>(
        c: Context,
        input: { scope: string; request: unknown; status?: number },
        execute: (tx: any, actor: RestoActor) => Promise<{ value: T; events: unknown[] }>,
    ) {
        const user = await requireUser(c);
        const key = normalizeIdempotencyKey(c.req.header('idempotency-key'));
        let emitted = 0;
        const outcome = await runIdempotentCommand(deps.db, {
            scope: `resto:${user.id}:${input.scope}`,
            key,
            request: input.request,
        }, async (tx) => {
            const actor = await resolveRestoActor(tx, user.id, { lock: true });
            const result = await execute(tx, actor);
            emitted = result.events.length;
            return { status: input.status ?? 200, body: { ok: true as const, data: result.value } };
        });
        if (emitted > 0) deps.onEventsCommitted?.();
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 200);
    }

    // ── Público (sin sesión) ──────────────────────────────────────────────────

    const slugParam = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60);

    app.get('/public/menus/:slug', async (c) => {
        const slug = slugParam.safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este menú.');
        const menu = await getPublicMenu(deps.db, slug.data);
        c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
        return c.json({ ok: true, data: menu });
    });

    // Mesa por QR (Fase 3). Sin sesión: el token del QR es la credencial.
    const tokenParam = (value: string | undefined, message: string) => {
        if (!value || !PUBLIC_TOKEN_RE.test(value)) throw new DomainError('not_found', message);
        return value;
    };

    app.get('/public/tables/:token', async (c) => {
        const token = tokenParam(c.req.param('token'), 'Este código QR no está activo. Pide ayuda al personal.');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicTable(deps.db, token) });
    });

    // Holgado a propósito: todo el salón comparte la IP del WiFi del local.
    // El freno por mesa es MAX_PENDING_ORDERS_PER_TABLE.
    app.post('/public/tables/:token/orders', rateLimit({ name: 'resto-table-order', limit: 40, windowMs: 60_000 }), async (c) => {
        const token = tokenParam(c.req.param('token'), 'Este código QR no está activo. Pide ayuda al personal.');
        const key = normalizeIdempotencyKey(c.req.header('idempotency-key'));
        if (!key) throw new DomainError('validation', 'Falta Idempotency-Key.');
        const input = parseBody(placeTableOrderSchema, await readJson(c));
        let emitted = 0;
        const outcome = await runIdempotentCommand(deps.db, {
            scope: `resto:public:${token}:PlaceTableOrder`,
            key,
            request: input,
        }, async (tx) => {
            const result = await placeTableOrderCommand(tx, token, input, {
                correlationId: c.get('correlationId' as never) as string,
                causationId: resolveCausationId(c.req.header('x-causation-id')),
            });
            emitted = result.events.length;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        if (emitted > 0) deps.onEventsCommitted?.();
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 201);
    });

    app.get('/public/orders/:trackingToken', async (c) => {
        const token = tokenParam(c.req.param('trackingToken'), 'No encontramos este pedido.');
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicOrder(deps.db, token) });
    });

    // ── Lecturas ──────────────────────────────────────────────────────────────

    app.get('/context', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const locations = (await listLocations(deps.db, actor)).map(toLocationDto);
        return c.json({
            ok: true,
            data: {
                user: { id: user.id, name: user.name, email: user.email },
                business: { id: actor.businessId, name: actor.businessName, isPersonal: actor.isPersonalBusiness },
                role: actor.role,
                permissions: actor.permissions,
                locations,
                catalog: { permissions: RESTO_PERMISSIONS, flags: RESTO_FLAGS },
            },
        });
    });

    app.get('/locations', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const rows = await listLocations(deps.db, actor);
        return c.json({ ok: true, data: rows.map(toLocationDto) });
    });

    app.get('/locations/:locationId', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const row = await loadLocationForActor(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return c.json({ ok: true, data: toLocationDto(row) });
    });

    // ── Commands (Tenant) ─────────────────────────────────────────────────────

    app.post('/locations', async (c) => {
        const raw = await readJson(c);
        const input = parseBody(createLocationSchema, raw);
        return runCommand(c, { scope: 'CreateLocation', request: input, status: 201 }, (tx, actor) =>
            createLocationCommand(tx, actor, commandContext(c, actor, null), input));
    });

    app.patch('/locations/:locationId/settings', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(updateLocationSettingsSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateLocationSettings:${locationId}`, request: input }, (tx, actor) =>
            updateLocationSettingsCommand(tx, actor, commandContext(c, actor, locationId), locationId, input));
    });

    app.post('/locations/:locationId/capabilities', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(setCapabilitySchema, await readJson(c));
        return runCommand(c, { scope: `SetCapability:${locationId}`, request: input }, (tx, actor) =>
            setLocationCapabilityCommand(tx, actor, commandContext(c, actor, locationId), locationId, input));
    });

    // ── Catalog (T3) ──────────────────────────────────────────────────────────
    // Datos a nivel Business; se opera desde un local, que define moneda,
    // precio y disponibilidad, y cuyo flag `catalog` habilita el módulo.

    app.get('/locations/:locationId/catalog', async (c) => {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        const location = await loadCatalogLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
        return c.json({ ok: true, data: await getLocationCatalog(deps.db, actor, location) });
    });

    app.post('/locations/:locationId/categories', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createCategorySchema, await readJson(c));
        return runCommand(c, { scope: `CreateCategory:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return createCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/categories/:categoryId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const categoryId = parseUuid(c.req.param('categoryId'), 'Categoría');
        const input = parseBody(updateCategorySchema, await readJson(c));
        return runCommand(c, { scope: `UpdateCategory:${categoryId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return updateCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, categoryId, input);
        });
    });

    app.post('/locations/:locationId/categories/:categoryId/archive', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const categoryId = parseUuid(c.req.param('categoryId'), 'Categoría');
        const input = parseBody(versionOnlySchema, await readJson(c));
        return runCommand(c, { scope: `ArchiveCategory:${categoryId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return archiveCategoryCommand(tx, actor, commandContext(c, actor, locationId), location, categoryId, input);
        });
    });

    app.post('/locations/:locationId/products', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createProductSchema, await readJson(c));
        return runCommand(c, { scope: `CreateProduct:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return createProductCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/products/:productId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(updateProductSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateProduct:${productId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return updateProductCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    const statusRoutes = [
        ['publish', 'published', 'PublishProduct'],
        ['unpublish', 'draft', 'UnpublishProduct'],
        ['archive', 'archived', 'ArchiveProduct'],
    ] as const;
    for (const [path, target, scope] of statusRoutes) {
        app.post(`/locations/:locationId/products/:productId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const productId = parseUuid(c.req.param('productId'), 'Producto');
            const input = parseBody(versionOnlySchema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${productId}`, request: input }, async (tx, actor) => {
                const location = await loadCatalogLocation(tx, actor, locationId);
                return changeProductStatusCommand(tx, actor, commandContext(c, actor, locationId), location, productId, target, input);
            });
        });
    }

    app.put('/locations/:locationId/products/:productId/offer', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setOfferSchema, await readJson(c));
        return runCommand(c, { scope: `SetOffer:${productId}:${locationId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setOfferCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    app.put('/locations/:locationId/products/:productId/availability', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setAvailabilitySchema, await readJson(c));
        return runCommand(c, { scope: `SetAvailability:${productId}:${locationId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setAvailabilityCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    app.put('/locations/:locationId/products/:productId/modifiers', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const productId = parseUuid(c.req.param('productId'), 'Producto');
        const input = parseBody(setModifiersSchema, await readJson(c));
        return runCommand(c, { scope: `SetModifiers:${productId}`, request: input }, async (tx, actor) => {
            const location = await loadCatalogLocation(tx, actor, locationId);
            return setModifiersCommand(tx, actor, commandContext(c, actor, locationId), location, productId, input);
        });
    });

    // ── Mesas y pedidos (Fase 3) ──────────────────────────────────────────────

    async function readOrderingLocation(c: Context) {
        const user = await requireUser(c);
        const actor = await resolveRestoActor(deps.db, user.id);
        return loadOrderingLocation(deps.db, actor, parseUuid(c.req.param('locationId'), 'Local'));
    }

    app.get('/locations/:locationId/tables', async (c) => {
        const location = await readOrderingLocation(c);
        return c.json({ ok: true, data: await listTables(deps.db, location) });
    });

    app.post('/locations/:locationId/tables', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createTableSchema, await readJson(c));
        return runCommand(c, { scope: `CreateTable:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return createTableCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.post('/locations/:locationId/tables/batch', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const input = parseBody(createTablesBatchSchema, await readJson(c));
        return runCommand(c, { scope: `CreateTablesBatch:${locationId}`, request: input, status: 201 }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return createTablesBatchCommand(tx, actor, commandContext(c, actor, locationId), location, input);
        });
    });

    app.patch('/locations/:locationId/tables/:tableId', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        const input = parseBody(updateTableSchema, await readJson(c));
        return runCommand(c, { scope: `UpdateTable:${tableId}`, request: input }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return updateTableCommand(tx, actor, commandContext(c, actor, locationId), location, tableId, input);
        });
    });

    const tableActions = [
        ['archive', 'ArchiveTable', archiveTableCommand],
        ['regenerate-qr', 'RegenerateTableQr', regenerateTableQrCommand],
    ] as const;
    for (const [path, scope, command] of tableActions) {
        app.post(`/locations/:locationId/tables/:tableId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
            const input = parseBody(tableVersionSchema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${tableId}`, request: input }, async (tx, actor) => {
                const location = await loadOrderingLocation(tx, actor, locationId);
                return (command as typeof regenerateTableQrCommand)(tx, actor, commandContext(c, actor, locationId), location, tableId, input) as any;
            });
        });
    }

    app.post('/locations/:locationId/tables/:tableId/close', async (c) => {
        const locationId = parseUuid(c.req.param('locationId'), 'Local');
        const tableId = parseUuid(c.req.param('tableId'), 'Mesa');
        return runCommand(c, { scope: `CloseTable:${tableId}`, request: { tableId } }, async (tx, actor) => {
            const location = await loadOrderingLocation(tx, actor, locationId);
            return closeTableCommand(tx, actor, commandContext(c, actor, locationId), location, tableId);
        });
    });

    app.get('/locations/:locationId/orders', async (c) => {
        const location = await readOrderingLocation(c);
        return c.json({ ok: true, data: await listOrders(deps.db, location) });
    });

    const orderActions = [
        ['accept', 'AcceptOrder', orderVersionSchema, acceptOrderCommand],
        ['ready', 'MarkOrderReady', orderVersionSchema, markOrderReadyCommand],
        ['recall', 'RecallOrder', orderVersionSchema, recallOrderCommand],
        ['serve', 'ServeOrder', orderVersionSchema, serveOrderCommand],
        ['close', 'CloseOrder', orderVersionSchema, closeOrderCommand],
        ['cancel', 'CancelOrder', cancelOrderSchema, cancelOrderCommand],
    ] as const;
    for (const [path, scope, schema, command] of orderActions) {
        app.post(`/locations/:locationId/orders/:orderId/${path}`, async (c) => {
            const locationId = parseUuid(c.req.param('locationId'), 'Local');
            const orderId = parseUuid(c.req.param('orderId'), 'Pedido');
            const input = parseBody(schema, await readJson(c));
            return runCommand(c, { scope: `${scope}:${orderId}`, request: input }, async (tx, actor) => {
                const location = await loadOrderingLocation(tx, actor, locationId);
                return (command as typeof cancelOrderCommand)(tx, actor, commandContext(c, actor, locationId), location, orderId, input as any);
            });
        });
    }

    /**
     * Tiempo real (ADR-018): SSE con solo metadatos del evento; el panel vuelve a
     * leer por la API con sus permisos. Ping cada 20 s para mantener la conexión.
     */
    app.get('/locations/:locationId/stream', async (c) => {
        const location = await readOrderingLocation(c);
        const encoder = new TextEncoder();
        let cleanup: (() => void) | null = null;
        let timer: ReturnType<typeof setInterval> | null = null;
        const stream = new ReadableStream({
            start(controller) {
                const send = (event: string, data: unknown) => {
                    try {
                        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
                    } catch {
                        cleanup?.();
                    }
                };
                send('ready', { locationId: location.id });
                cleanup = subscribeLocationEvents(location.id, (message) => send('domain', message));
                timer = setInterval(() => send('ping', { ts: Date.now() }), 20_000);
            },
            cancel() {
                cleanup?.();
                if (timer) clearInterval(timer);
            },
        });
        return new Response(stream, {
            headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
            },
        });
    });

    return app;
}

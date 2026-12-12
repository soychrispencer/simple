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

    return app;
}

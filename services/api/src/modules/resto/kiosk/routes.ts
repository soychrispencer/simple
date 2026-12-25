import type { Context, Hono } from 'hono';
import { DomainError } from '../../platform/domain/errors.js';
import { resolveCausationId, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { normalizeIdempotencyKey, runIdempotentCommand } from '../../platform/domain/idempotency.js';
import { rateLimit } from '../../../lib/rate-limit.js';
import { newPublicToken } from '../ordering/service.js';
import { correlationOf, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import { getPublicOrder } from '../ordering/public.js';
import { ensureCheckoutUrl, type MercadoPagoGateway } from '../settlement/mercadopago.js';
import { createKiosk, deleteKiosk, getPublicKiosk, kioskSchema, listKiosks, loadKioskLocation, placeKioskOrderCommand, placeKioskOrderSchema, requestKioskCardPayment, updateKiosk, updateKioskSchema } from './service.js';

export function registerKioskRoutes(app: Hono, { db, readActor, afterCommit }: RestoRouteKit, gateway: MercadoPagoGateway): void {
    const base = '/locations/:locationId/kiosks';
    const read = async (c: Context) => {
        c.header('Cache-Control', 'no-store');
        return loadKioskLocation(db, await readActor(c), parseUuid(c.req.param('locationId'), 'Local'));
    };
    const kioskId = (c: Context) => parseUuid(c.req.param('id'), 'Tótem');
    app.get(base, async (c) => c.json({ ok: true, data: await listKiosks(db, await read(c)) }));
    app.post(base, async (c) => {
        const location = await read(c);
        return c.json({ ok: true, data: await createKiosk(db, location, parseBody(kioskSchema, await readJson(c))) }, 201);
    });
    app.patch(`${base}/:id`, async (c) => {
        const location = await read(c);
        return c.json({ ok: true, data: await updateKiosk(db, location, kioskId(c), parseBody(updateKioskSchema, await readJson(c))) });
    });
    /** Deja sin efecto el enlace anterior: una pantalla perdida deja de tomar pedidos. */
    app.post(`${base}/:id/renew`, async (c) => {
        const location = await read(c);
        return c.json({ ok: true, data: await updateKiosk(db, location, kioskId(c), { publicToken: newPublicToken() }) });
    });
    app.delete(`${base}/:id`, async (c) => {
        const location = await read(c);
        await deleteKiosk(db, location, kioskId(c));
        return c.json({ ok: true, data: { deleted: true } });
    });

    app.get('/public/kiosks/:token', async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicKiosk(db, c.req.param('token')) });
    });
    app.post('/public/kiosks/:token/orders/:trackingToken/card', rateLimit({ name: 'resto-kiosk-card', limit: 20, windowMs: 60_000 }), async (c) => {
        const trackingToken = c.req.param('trackingToken') ?? '';
        const result = await db.transaction((tx: any) => requestKioskCardPayment(tx, c.req.param('token') ?? '', trackingToken, { correlationId: correlationOf(c), causationId: null }));
        afterCommit(result.events);
        await ensureCheckoutUrl(db, gateway, result.value.paymentId);
        return c.json({ ok: true, data: await getPublicOrder(db, trackingToken) }, 201);
    });
    app.post('/public/kiosks/:token/orders', rateLimit({ name: 'resto-kiosk-order', limit: 40, windowMs: 60_000 }), async (c) => {
        const token = c.req.param('token') ?? '';
        requireIdempotencyKey(c);
        const input = parseBody(placeKioskOrderSchema, await readJson(c));
        if (token.length > 40) throw new DomainError('not_found', 'Este tótem no está activo.');
        let events: DomainEventEnvelope[] = [];
        const outcome = await runIdempotentCommand(db, { scope: `resto:public:${token}:PlaceKioskOrder`, key: normalizeIdempotencyKey(c.req.header('idempotency-key')), request: input }, async (tx) => {
            const result = await placeKioskOrderCommand(tx, token, input, { correlationId: correlationOf(c), causationId: resolveCausationId(c.req.header('x-causation-id')) });
            events = result.events;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        afterCommit(events);
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return c.json(outcome.body, outcome.status as 201);
    });
}

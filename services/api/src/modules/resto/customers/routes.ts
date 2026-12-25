import type { Context, Hono } from 'hono';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { restoLocations, restoOrders } from '../../../db/schema/resto.js';
import { rateLimit } from '../../../lib/rate-limit.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, resolveCausationId, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { normalizeIdempotencyKey, runIdempotentCommand } from '../../platform/domain/idempotency.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import type { SendReceiptMail } from '../fiscal/public.js';
import { getPublicOrder, PUBLIC_TOKEN_RE } from '../ordering/public.js';
import { localDate } from '../reports/service.js';
import { commandContext, correlationOf, parseBody, parseUuid, readJson, requireIdempotencyKey, type RestoRouteKit } from '../shared/http.js';
import { RESTO_VERTICAL, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { resolveCoupon } from './benefits.js';
import { cancelCampaignCommand, createCampaignCommand, getAudiences, getSubscription, listCampaigns, sendCampaignTest, unsubscribeCommand } from './campaigns.js';
import { feedbackReceivedV1 } from './events.js';
import { insertFeedback, listFeedback, reviewFeedback } from './feedback.js';
import { getPublicGiftCard, issueGiftCardCommand, listGiftCards, lookupGiftCard, voidGiftCardCommand } from './gift-cards.js';
import { emailReservation } from './mail.js';
import {
    cancelPublicReservationCommand, createReservationCommand, getBookingInfo, getPublicReservation, getPublicSlots, joinWaitlistCommand, listReservations,
    notifyReservationCommand, publicBookingCommand, setReservationStatusCommand, updateReservationCommand,
} from './reservations.js';
import {
    adjustPointsSchema, campaignTestSchema, couponActiveSchema, couponCodeSchema, createCampaignSchema, createCouponSchema, customerSearchSchema, feedbackInputSchema, giftCardLookupSchema, issueGiftCardSchema, joinSchema,
    orderCustomerSchema, publicBookingSchema, reservationStatusSchema, saveCustomerSchema, slotsQuerySchema, staffReservationSchema, updateCustomerSchema, updateReservationSchema, waitlistSchema,
} from './schemas.js';
import {
    adjustPointsCommand, applyCouponCommand, createCouponCommand, createCustomerCommand, deleteCustomerCommand, exportMarketing, getCustomer, joinFromOrder, listCoupons, listCustomers,
    loadCustomersLocation, redeemRewardCommand, setOrderCustomerCommand, toggleCouponCommand, updateCustomerCommand,
} from './service.js';

type Output = { value: unknown; events: DomainEventEnvelope[] };
type Run<S extends z.ZodTypeAny> = (tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: z.output<S>, id: string) => Promise<Output>;

const couponCheckSchema = couponCodeSchema.extend({ subtotalMinor: z.number().int().min(0).max(1_000_000_000) });

export function registerCustomerRoutes(app: Hono, { db, readActor, runCommand, afterCommit }: RestoRouteKit, sendMail?: SendReceiptMail): void {
    const base = '/locations/:locationId';
    const locationParam = (c: Context) => parseUuid(c.req.param('locationId'), 'Local');
    async function read(c: Context) {
        const actor = await readActor(c);
        c.header('Cache-Control', 'no-store');
        return { actor, location: await loadCustomersLocation(db, actor, locationParam(c)) };
    }
    /** Comando sobre el local, con el recurso `:id` cuando la ruta lo lleva. */
    function command<S extends z.ZodTypeAny>(method: 'post' | 'patch' | 'put' | 'delete', path: string, name: string, schema: S, run: Run<S>, options: { keyed?: boolean; status?: number } = {}) {
        app.on(method.toUpperCase(), `${base}${path}`, async (c) => {
            if (options.keyed) requireIdempotencyKey(c);
            const locationId = locationParam(c);
            const id = path.includes(':id') ? parseUuid(c.req.param('id'), 'Registro') : '';
            const input = parseBody(schema, method === 'delete' || schema === nothing ? {} : await readJson(c));
            return runCommand(c, { scope: `${name}:${id || locationId}`, request: input, status: options.status }, async (tx, actor) =>
                run(tx, actor, commandContext(c, actor, locationId), await loadCustomersLocation(tx, actor, locationId), input, id));
        });
    }
    const nothing: z.ZodTypeAny = z.object({});

    // ── Clientes ──
    app.get(`${base}/customers`, async (c) => {
        const { actor } = await read(c);
        return c.json({ ok: true, data: await listCustomers(db, actor, parseBody(customerSearchSchema, c.req.query())) });
    });
    app.get(`${base}/customers/export`, async (c) => {
        const { actor } = await read(c);
        c.header('Content-Type', 'text/csv; charset=utf-8');
        c.header('Content-Disposition', 'attachment; filename="clientes.csv"');
        return c.body(await exportMarketing(db, actor));
    });
    app.get(`${base}/customers/:id`, async (c) => {
        const { actor } = await read(c);
        return c.json({ ok: true, data: await getCustomer(db, actor, parseUuid(c.req.param('id'), 'Cliente')) });
    });
    command('post', '/customers', 'CreateCustomer', saveCustomerSchema, (tx, actor, context, location, input) => createCustomerCommand(tx, actor, context, location, input), { status: 201 });
    command('put', '/customers/:id', 'UpdateCustomer', updateCustomerSchema, (tx, actor, context, location, input, id) => updateCustomerCommand(tx, actor, context, location, id, input));
    command('delete', '/customers/:id', 'DeleteCustomer', nothing, (tx, actor, context, location, _input, id) => deleteCustomerCommand(tx, actor, context, location, id));
    command('post', '/customers/:id/points', 'AdjustPoints', adjustPointsSchema, (tx, actor, context, location, input, id) => adjustPointsCommand(tx, actor, context, location, id, input), { keyed: true });

    // ── En un pedido ──
    command('put', '/orders/:id/customer', 'SetOrderCustomer', orderCustomerSchema, (tx, actor, context, location, input, id) => setOrderCustomerCommand(tx, actor, context, location, id, input.customerId));
    command('post', '/orders/:id/reward', 'RedeemReward', nothing, (tx, actor, context, location, _input, id) => redeemRewardCommand(tx, actor, context, location, id), { keyed: true });
    command('post', '/orders/:id/coupon', 'ApplyCoupon', couponCodeSchema, (tx, actor, context, location, input, id) => applyCouponCommand(tx, actor, context, location, id, input.code), { keyed: true });

    // ── Cupones y tarjetas de regalo ──
    app.get(`${base}/coupons`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: await listCoupons(db, actor, location) });
    });
    command('post', '/coupons', 'CreateCoupon', createCouponSchema, (tx, actor, context, location, input) => createCouponCommand(tx, actor, context, location, input), { status: 201 });
    command('patch', '/coupons/:id', 'ToggleCoupon', couponActiveSchema, (tx, actor, context, location, input, id) => toggleCouponCommand(tx, actor, context, location, id, input.active));
    // ── Campañas ──
    app.get(`${base}/campaigns`, async (c) => {
        const { actor, location } = await read(c);
        return c.json({ ok: true, data: { items: await listCampaigns(db, actor, location), audiences: await getAudiences(db, actor) } });
    });
    app.post(`${base}/campaigns/test`, rateLimit({ name: 'resto-campaign-test', limit: 5, windowMs: 60_000 }), async (c) => {
        const { actor, location } = await read(c);
        await sendCampaignTest(db, sendMail, actor, location, parseBody(campaignTestSchema, await readJson(c)));
        return c.json({ ok: true });
    });
    command('post', '/campaigns', 'CreateCampaign', createCampaignSchema, (tx, actor, context, location, input) => createCampaignCommand(tx, actor, context, location, input), { keyed: true, status: 201 });
    command('post', '/campaigns/:id/cancel', 'CancelCampaign', nothing, (tx, actor, context, location, _input, id) => cancelCampaignCommand(tx, actor, context, location, id));

    app.get(`${base}/gift-cards`, async (c) => {
        const { actor } = await read(c);
        return c.json({ ok: true, data: await listGiftCards(db, actor) });
    });
    app.post(`${base}/gift-cards/lookup`, async (c) => {
        const { actor } = await read(c);
        return c.json({ ok: true, data: await lookupGiftCard(db, actor, parseBody(giftCardLookupSchema, await readJson(c)).code) });
    });
    command('post', '/gift-cards', 'IssueGiftCard', issueGiftCardSchema, (tx, actor, context, location, input) => issueGiftCardCommand(tx, actor, context, location, input), { keyed: true, status: 201 });
    command('post', '/gift-cards/:id/void', 'VoidGiftCard', nothing, (tx, actor, context, location, _input, id) => voidGiftCardCommand(tx, actor, context, location, id));

    // ── Reservas ──
    app.get(`${base}/reservations`, async (c) => {
        const { actor, location } = await read(c);
        const date = z.iso.date().safeParse(c.req.query('date'));
        return c.json({ ok: true, data: await listReservations(db, actor, location, date.success ? date.data : localDate(location.timezone, new Date())) });
    });
    command('post', '/reservations', 'CreateReservation', staffReservationSchema, (tx, actor, context, location, input) => createReservationCommand(tx, actor, context, location, input), { keyed: true, status: 201 });
    command('patch', '/reservations/:id', 'UpdateReservation', updateReservationSchema, (tx, actor, context, location, input, id) => updateReservationCommand(tx, actor, context, location, id, input));
    command('post', '/reservations/:id/status', 'SetReservationStatus', reservationStatusSchema, (tx, actor, context, location, input, id) => setReservationStatusCommand(tx, actor, context, location, id, input));
    command('post', '/reservations/:id/notify', 'NotifyReservation', nothing, (tx, actor, context, location, _input, id) => notifyReservationCommand(tx, actor, context, location, id));

    // ── Opiniones ──
    app.get(`${base}/feedback`, async (c) => {
        const { actor, location } = await read(c);
        requirePermission(actor, 'customers:manage');
        return c.json({ ok: true, data: await listFeedback(db, location) });
    });
    app.post(`${base}/feedback/:id/review`, async (c) => {
        const { actor, location } = await read(c);
        requirePermission(actor, 'customers:manage');
        await reviewFeedback(db, location, parseUuid(c.req.param('id'), 'Opinión'));
        return c.json({ ok: true });
    });

    // ── Público ───────────────────────────────────────────────────────────────

    const slugOf = (c: Context) => {
        const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(60).safeParse(c.req.param('slug'));
        if (!slug.success) throw new DomainError('not_found', 'No encontramos este local.');
        return slug.data;
    };
    const publicBase = (c: Context) => ({ actor: { type: 'public' as const }, vertical: RESTO_VERTICAL, correlationId: correlationOf(c), causationId: resolveCausationId(c.req.header('x-causation-id')) });
    async function publicCommand<T>(c: Context, scope: string, request: unknown, run: (tx: any) => Promise<{ value: T; events: DomainEventEnvelope[] }>) {
        requireIdempotencyKey(c);
        let events: DomainEventEnvelope[] = [];
        const outcome = await runIdempotentCommand(db, { scope: `resto:public:${scope}`, key: normalizeIdempotencyKey(c.req.header('idempotency-key')), request }, async (tx) => {
            const result = await run(tx);
            events = result.events;
            return { status: 201, body: { ok: true as const, data: result.value } };
        });
        afterCommit(events);
        if (outcome.replayed) c.header('Idempotent-Replayed', 'true');
        return outcome;
    }

    app.post('/public/menus/:slug/coupons/check', rateLimit({ name: 'resto-coupon', limit: 15, windowMs: 60_000 }), async (c) => {
        const input = parseBody(couponCheckSchema, await readJson(c));
        const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(and(sql`lower(${restoLocations.slug}) = ${slugOf(c)}`, eq(restoLocations.status, 'active'))).limit(1);
        if (!location) throw new DomainError('not_found', 'No encontramos este local.');
        const { coupon, amountMinor } = await resolveCoupon(db, location, input.code, input.subtotalMinor, new Date());
        return c.json({ ok: true, data: { code: coupon.code, kind: coupon.kind, value: coupon.value, minSubtotalMinor: coupon.minSubtotalMinor, amountMinor } });
    });

    app.get('/public/reservations/:slug/info', async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getBookingInfo(db, slugOf(c)) });
    });
    app.get('/public/reservations/:slug/slots', rateLimit({ name: 'resto-slots', limit: 60, windowMs: 60_000 }), async (c) => {
        const { date, party } = parseBody(slotsQuerySchema, c.req.query());
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicSlots(db, slugOf(c), date, party) });
    });
    app.post('/public/reservations/:slug/bookings', rateLimit({ name: 'resto-booking', limit: 8, windowMs: 60_000 }), async (c) => {
        const slug = slugOf(c);
        const input = parseBody(publicBookingSchema, await readJson(c));
        const outcome = await publicCommand(c, `${slug}:Book`, input, (tx) => publicBookingCommand(tx, slug, input, publicBase(c)));
        if (sendMail && input.email && !outcome.replayed) {
            const { data } = outcome.body as { data: Parameters<typeof emailReservation>[1] };
            void emailReservation(sendMail, data, input.email).catch((error: unknown) => console.warn('[resto] no se pudo enviar la confirmación de una reserva', error));
        }
        return c.json(outcome.body, outcome.status as 201);
    });
    app.post('/public/reservations/:slug/waitlist', rateLimit({ name: 'resto-waitlist', limit: 20, windowMs: 60_000 }), async (c) => {
        const slug = slugOf(c);
        const input = parseBody(waitlistSchema, await readJson(c));
        const outcome = await publicCommand(c, `${slug}:Wait`, input, (tx) => joinWaitlistCommand(tx, slug, input, publicBase(c)));
        return c.json(outcome.body, outcome.status as 201);
    });
    app.get('/public/bookings/:token', async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicReservation(db, c.req.param('token') ?? '') });
    });
    app.post('/public/bookings/:token/cancel', rateLimit({ name: 'resto-booking-cancel', limit: 10, windowMs: 60_000 }), async (c) => {
        const result = await db.transaction((tx: any) => cancelPublicReservationCommand(tx, c.req.param('token') ?? '', publicBase(c)));
        afterCommit(result.events);
        return c.json({ ok: true, data: result.value });
    });

    app.get('/public/subscriptions/:token', rateLimit({ name: 'resto-subscription', limit: 30, windowMs: 60_000 }), async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getSubscription(db, c.req.param('token') ?? '') });
    });
    // El botón "Cancelar suscripción" de Gmail y otros envía este POST con un formulario: no se lee el cuerpo.
    app.post('/public/subscriptions/:token/unsubscribe', rateLimit({ name: 'resto-unsubscribe', limit: 30, windowMs: 60_000 }), async (c) => {
        const result = await db.transaction((tx: any) => unsubscribeCommand(tx, c.req.param('token') ?? '', publicBase(c)));
        afterCommit(result.events);
        return c.json({ ok: true, data: result.value });
    });

    app.get('/public/gift-cards/:code', rateLimit({ name: 'resto-gift-card', limit: 15, windowMs: 60_000 }), async (c) => {
        c.header('Cache-Control', 'no-store');
        return c.json({ ok: true, data: await getPublicGiftCard(db, c.req.param('code') ?? '') });
    });

    /** El pedido de quien tiene su enlace de seguimiento. */
    async function guestOrder<T>(c: Context, run: (tx: any, order: typeof restoOrders.$inferSelect, location: RestoLocationRow, context: CommandContext) => Promise<T & DomainEventEnvelope[]>) {
        const token = c.req.param('trackingToken') ?? '';
        const missing = () => new DomainError('not_found', 'No encontramos este pedido.');
        if (!PUBLIC_TOKEN_RE.test(token)) throw missing();
        const events = await db.transaction(async (tx: any) => {
            const [order] = await tx.select().from(restoOrders).where(eq(restoOrders.trackingToken, token)).limit(1).for('update');
            if (!order) throw missing();
            const [location] = await tx.select().from(restoLocations).where(eq(restoLocations.id, order.locationId)).limit(1);
            return run(tx, order, location, { ...publicBase(c), businessId: location.accountId, locationId: location.id });
        });
        afterCommit(events);
        return c.json({ ok: true, data: await getPublicOrder(db, token) }, 201);
    }
    app.post('/public/orders/:trackingToken/loyalty', rateLimit({ name: 'resto-join', limit: 20, windowMs: 60_000 }), async (c) => {
        const input = parseBody(joinSchema, await readJson(c));
        return guestOrder(c, (tx, order, location, context) => joinFromOrder(tx, context, location, order, input));
    });
    app.post('/public/orders/:trackingToken/feedback', rateLimit({ name: 'resto-feedback', limit: 20, windowMs: 60_000 }), async (c) => {
        const input = parseBody(feedbackInputSchema, await readJson(c));
        return guestOrder(c, async (tx, order, location, context) => {
            await insertFeedback(tx, order, location, input, new Date());
            const events = [buildEvent(feedbackReceivedV1, context, { aggregateId: order.id, payload: { rating: input.rating } })];
            await writeOutbox(tx, events);
            return events;
        });
    });
}

import { parseLimit } from '../../lib/query-params.js';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { ticketOrders } from '../../db/schema/tickets.js';
import { rateLimit } from '../../lib/rate-limit.js';
import {
    createTicketCheckout,
    generatePublicTicketPdf,
    getPublicTicketOrderView,
} from './checkout-and-payments.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { getPublicTicketEventBySlug, listPublicTicketEvents } from './events.js';
import { getTicketOrganizerBySlug, mapOrganizerToView } from './organizers.js';
import { previewPublicEventCoupon } from './promotions.js';
import { joinPublicEventWaitlist } from './seatmaps-and-waitlist.js';
import { transferPublicTicket } from './transfers-and-webhooks.js';
import { listBuyerOrdersForUser, recoverBuyerOrdersByEmail } from './my-tickets.js';
import { getOrganizerReputation } from './event-config.js';
import { isPaidOrderStatus } from './pricing.js';
import { mountModernPublicRoutes } from './routes-public-modern.js';
import { verifyOrderAccessToken } from './utils.js';
import {
    createCheckoutSchema,
    handleTicketsError,
    type TicketsRouterDeps,
} from './router-shared.js';

export function createPublicTicketsRouter(deps: Pick<TicketsRouterDeps, 'authUser'>) {
    const app = new Hono();

    app.get('/events', async (c) => {
        try {
            const events = await listPublicTicketEvents({
                q: c.req.query('q'),
                category: c.req.query('category'),
                commune: c.req.query('commune'),
                includePast: c.req.query('includePast') === 'true',
                from: c.req.query('from'),
                to: c.req.query('to'),
                onlyFree: c.req.query('free') === 'true',
                limit: parseLimit(c.req.query('limit'), 36, 100),
            });
            return c.json({ ok: true, events });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:slug', async (c) => {
        try {
            const event = await getPublicTicketEventBySlug(
                c.req.param('slug'),
                c.req.query('code') ?? c.req.query('invite') ?? null,
            );
            if (!event) return c.json({ ok: false, error: 'Evento no encontrado.' }, 404);
            return c.json({ ok: true, event });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:slug/coupon-preview', async (c) => {
        try {
            const schema = z.object({
                couponCode: z.string().trim().min(2).max(50),
                items: z
                    .array(
                        z.object({
                            ticketTypeId: z.string().uuid(),
                            quantity: z.number().int().min(1).max(50),
                        }),
                    )
                    .min(1),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de cupón inválidos.' }, 400);
            }
            const preview = await previewPublicEventCoupon({
                slug: c.req.param('slug') ?? '',
                couponCode: parsed.data.couponCode,
                items: parsed.data.items,
            });
            return c.json(preview);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/organizers/:slug', async (c) => {
        try {
            const organizer = await getTicketOrganizerBySlug(c.req.param('slug'));
            if (!organizer) return c.json({ ok: false, error: 'Organizador no encontrado.' }, 404);
            const [events, reputation] = await Promise.all([
                listPublicTicketEvents({ organizerId: organizer.id, limit: 60 }),
                getOrganizerReputation(organizer.id),
            ]);
            return c.json({
                ok: true,
                organizer: { ...mapOrganizerToView(organizer), mpUserId: null, bankTransferInstructions: null, ...reputation },
                events,
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post(
        '/events/:slug/checkout',
        rateLimit({ name: 'tickets-checkout', limit: 20, windowMs: 60_000 }),
        async (c) => {
            try {
                const raw = await c.req.json().catch(() => null);
                const parsed = createCheckoutSchema.safeParse(raw);
                if (!parsed.success) {
                    return c.json(
                        {
                            ok: false,
                            error: parsed.error.issues[0]?.message ?? 'Datos de compra inválidos.',
                        },
                        400,
                    );
                }
                const user = await deps.authUser(c);
                const result = await createTicketCheckout({
                    eventSlug: c.req.param('slug') ?? '',
                    payload: parsed.data,
                    buyerUserId: user?.id ?? null,
                });
                return c.json(result);
            } catch (error) {
                return handleTicketsError(c, error);
            }
        },
    );

    app.get('/orders/:publicId', async (c) => {
        try {
            const user = await deps.authUser(c);
            const token = c.req.query('token');
            const order = await getPublicTicketOrderView({
                publicId: c.req.param('publicId'),
                accessToken: token,
                authenticatedUserId: user?.id ?? null,
            });
            if (!order) return c.json({ ok: false, error: 'Orden no encontrada.' }, 404);
            c.header('Cache-Control', 'no-store');
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/orders/:publicId/tickets/:code/pdf', async (c) => {
        try {
            const user = await deps.authUser(c);
            const token = c.req.query('token');
            const pdf = await generatePublicTicketPdf({
                publicId: c.req.param('publicId'),
                ticketCode: c.req.param('code'),
                accessToken: token,
                authenticatedUserId: user?.id ?? null,
            });
            return new Response(Buffer.from(pdf.bytes), {
                status: 200,
                headers: {
                    'Content-Type': 'application/pdf',
                    'Content-Disposition': `attachment; filename="${pdf.filename}"`,
                    'Cache-Control': 'no-store',
                },
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post(
        '/orders/:publicId/resend',
        rateLimit({ name: 'tickets-order-resend', limit: 5, windowMs: 10 * 60_000 }),
        async (c) => {
            try {
                const user = await deps.authUser(c);
                const token = c.req.query('token') ?? (await c.req.json().catch(() => ({})))?.token;
                const order = await db.query.ticketOrders.findFirst({
                    where: eq(ticketOrders.publicId, (c.req.param('publicId') ?? '').trim()),
                });
                if (!order) return c.json({ ok: false, error: 'Orden no encontrada.' }, 404);

                const allowed = Boolean(
                    (typeof token === 'string' && verifyOrderAccessToken(order.id, order.accessTokenHash, token))
                    || (user?.id && order.buyerUserId === user.id),
                );
                if (!allowed) return c.json({ ok: false, error: 'No autorizado.' }, 403);
                if (!isPaidOrderStatus(order.status)) {
                    return c.json({ ok: false, error: 'La orden aún no está pagada.' }, 409);
                }

                const delivery = await db.transaction((tx) =>
                    enqueueTicketDeliveryTx(tx, {
                        accountId: order.accountId,
                        orderId: order.id,
                        recipientEmail: order.buyerEmail,
                        kind: 'resend',
                    }),
                );
                const outcome = await deliverSingleTicketEmail(delivery.id);
                return c.json({ ok: true, deliveryStatus: outcome.status });
            } catch (error) {
                return handleTicketsError(c, error);
            }
        },
    );

    app.post(
        '/events/:slug/waitlist',
        rateLimit({ name: 'tickets-waitlist-join', limit: 15, windowMs: 10 * 60_000 }),
        async (c) => {
            try {
                const schema = z.object({
                    ticketTypeId: z.string().uuid().nullable().optional(),
                    email: z.string().trim().email(),
                    fullName: z.string().trim().min(2).max(160),
                    phone: z.string().trim().max(40).nullable().optional(),
                    quantity: z.number().int().min(1).max(10).optional(),
                });
                const parsed = schema.safeParse(await c.req.json().catch(() => null));
                if (!parsed.success) {
                    return c.json(
                        { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de lista de espera inválidos.' },
                        400,
                    );
                }
                const res = await joinPublicEventWaitlist({
                    slug: c.req.param('slug') ?? '',
                    payload: parsed.data,
                });
                return c.json(res, 201);
            } catch (error) {
                return handleTicketsError(c, error);
            }
        },
    );

    app.post(
        '/orders/:publicId/tickets/:code/transfer',
        rateLimit({ name: 'tickets-transfer', limit: 10, windowMs: 10 * 60_000 }),
        async (c) => {
            try {
                const user = await deps.authUser(c);
                const raw = await c.req.json().catch(() => null);
                const schema = z.object({
                    toName: z.string().trim().min(2).max(160),
                    toEmail: z.string().trim().email(),
                    token: z.string().trim().optional(),
                });
                const parsed = schema.safeParse(raw);
                if (!parsed.success) {
                    return c.json(
                        { ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de transferencia inválidos.' },
                        400,
                    );
                }
                const accessToken = c.req.query('token') ?? parsed.data.token ?? null;
                const res = await transferPublicTicket({
                    publicId: c.req.param('publicId') ?? '',
                    ticketCode: c.req.param('code') ?? '',
                    accessToken,
                    authenticatedUserId: user?.id ?? null,
                    toName: parsed.data.toName,
                    toEmail: parsed.data.toEmail,
                });
                return c.json(res);
            } catch (error) {
                return handleTicketsError(c, error);
            }
        },
    );

    app.get('/my-orders', async (c) => {
        try {
            const user = await deps.authUser(c);
            if (!user) {
                return c.json({ ok: true, authenticated: false, orders: [] });
            }
            const orders = await listBuyerOrdersForUser({
                userId: user.id,
                email: user.email ?? null,
            });
            c.header('Cache-Control', 'no-store');
            return c.json({ ok: true, authenticated: true, orders });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post(
        '/my-orders/recover',
        rateLimit({ name: 'tickets-recover-orders', limit: 5, windowMs: 10 * 60_000 }),
        async (c) => {
            try {
                const schema = z.object({
                    email: z.string().trim().email('Ingresa un correo electrónico válido.'),
                });
                const parsed = schema.safeParse(await c.req.json().catch(() => null));
                if (!parsed.success) {
                    return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Correo inválido.' }, 400);
                }
                const res = await recoverBuyerOrdersByEmail({
                    email: parsed.data.email,
                    originHeader: c.req.header('origin') ?? null,
                });
                return c.json(res);
            } catch (error) {
                return handleTicketsError(c, error);
            }
        },
    );

    mountModernPublicRoutes(app, deps);

    return app;
}

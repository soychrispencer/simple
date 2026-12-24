import { logger } from '@simple/logger';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { rateLimit } from '../../lib/rate-limit.js';
import { requestEventAccess } from './access-requests.js';
import { trackEventActivity } from './analytics.js';
import { answerEventQuestion, handleMcpRequest } from './assistant.js';
import { setEmailPreference } from './campaigns.js';
import { quoteTicketCheckout } from './checkout-pricing.js';
import { createReview, getMyCommunity, listOrganizerReviews, setFavorite, setFollow } from './community.js';
import { generateCertificatePdf, getEventIcs } from './documents.js';
import { requireOrderAccess } from './order-access.js';
import { generatePublicTicketPdf, getSingleTicketView } from './order-view.js';
import { pollEventQueue } from './queue.js';
import { createRefundRequest } from './refund-requests.js';
import { cancelResaleListing, createResaleListing } from './resale.js';
import { createCheckoutSchema, handleTicketsError, parseBody, type TicketsRouterDeps } from './router-shared.js';
import { transferPublicTicket } from './transfers-and-webhooks.js';
import { TicketDomainError } from './utils.js';

const TEN_MINUTES = 10 * 60_000;

export function mountModernPublicRoutes(app: Hono, deps: Pick<TicketsRouterDeps, 'authUser'>) {
    const handle = (run: (c: Context) => Promise<object>) => async (c: Context) => {
        try {
            const result = await run(c);
            return result instanceof Response ? result : c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    };
    const param = (c: Context, name: string) => c.req.param(name) ?? '';
    const limit = (name: string, max: number, windowMs = TEN_MINUTES) => rateLimit({ name: `tickets-${name}`, limit: max, windowMs });
    const requireUser = async (c: Context) => {
        const user = await deps.authUser(c);
        if (!user) throw new TicketDomainError('Inicia sesión para continuar.', 'UNAUTHORIZED', 401);
        return user;
    };
    const credentials = async (c: Context) => ({ accessToken: c.req.query('token') ?? null, authenticatedUserId: (await deps.authUser(c))?.id ?? null });
    const loadOrder = async (c: Context) => requireOrderAccess({ publicId: param(c, 'publicId'), ...await credentials(c) });
    const pdf = ({ filename, bytes }: { filename: string; bytes: Uint8Array }) => new Response(Buffer.from(bytes), {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'no-store' },
    });

    // ── Evento ───────────────────────────────────────────────────────────────
    app.post('/events/:slug/quote', limit('quote', 120, 60_000), handle(async (c) => quoteTicketCheckout(param(c, 'slug'), await parseBody(c, createCheckoutSchema.pick({
        items: true, addons: true, couponCode: true, referralCode: true, giftCardCode: true, donationAmount: true, inviteCode: true,
    }).extend({ buyerEmail: z.string().trim().max(255).optional() })))));
    app.post('/events/:slug/track', limit('track', 120, 60_000), handle(async (c) => {
        const body = await parseBody(c, z.object({ kind: z.enum(['view', 'checkout_start']), source: z.string().max(120).nullable().optional() }));
        await trackEventActivity(param(c, 'slug'), body.kind, body.source);
        return { ok: true };
    }));
    app.post('/events/:slug/queue', limit('queue', 60, 60_000), handle(async (c) => {
        const body = await parseBody(c, z.object({ token: z.string().max(120).nullable().optional() }));
        return pollEventQueue(param(c, 'slug'), body.token);
    }));
    app.post('/events/:slug/access-request', limit('access-request', 10), handle(async (c) => requestEventAccess(param(c, 'slug'), await parseBody(c, z.object({
        ticketTypeId: z.string().uuid(),
        fullName: z.string().trim().min(2, 'Escribe tu nombre.').max(160),
        email: z.string().trim().email('Ingresa un correo válido.').max(255),
        message: z.string().trim().max(1000).optional(),
        quantity: z.number().int().min(1).max(20).optional(),
    })))));
    app.post('/events/:slug/ask', limit('ask', 15), handle(async (c) => {
        const { question } = await parseBody(c, z.object({ question: z.string().trim().min(4, 'Escribe tu pregunta.').max(400) }));
        return answerEventQuestion(param(c, 'slug'), question);
    }));
    app.get('/events/:slug/calendar.ics', handle(async (c) => new Response(await getEventIcs(param(c, 'slug')), {
        headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="evento.ics"' },
    })));

    // ── Comunidad ────────────────────────────────────────────────────────────
    app.get('/me/community', handle(async (c) => {
        const user = await deps.authUser(c);
        c.header('Cache-Control', 'no-store');
        return user ? { ...await getMyCommunity(user.id), authenticated: true } : { ok: true, authenticated: false, favorites: [], favoriteSlugs: [], following: [] };
    }));
    const flag = z.object({ active: z.boolean() });
    app.post('/events/:slug/favorite', handle(async (c) => setFavorite((await requireUser(c)).id, param(c, 'slug'), (await parseBody(c, flag)).active)));
    app.post('/organizers/:slug/follow', handle(async (c) => setFollow((await requireUser(c)).id, param(c, 'slug'), (await parseBody(c, flag)).active)));
    app.get('/organizers/:slug/reviews', handle((c) => listOrganizerReviews(param(c, 'slug'))));
    app.post('/email-preferences', limit('email-preferences', 30), handle(async (c) => setEmailPreference(await parseBody(c, z.object({
        accountId: z.string().uuid(), email: z.string().trim().email().max(255), signature: z.string().max(200), subscribed: z.boolean(),
    })))));

    // ── Orden ────────────────────────────────────────────────────────────────
    app.post('/orders/:publicId/refund-request', limit('refund-request', 10), handle(async (c) => createRefundRequest({
        order: await loadOrder(c),
        ...await parseBody(c, z.object({ reason: z.string().trim().min(3, 'Cuéntanos el motivo.').max(1000), ticketCodes: z.array(z.string().max(32)).max(200).optional() })),
    })));
    app.post('/orders/:publicId/review', limit('review', 10), handle(async (c) => createReview(await loadOrder(c), await parseBody(c, z.object({
        rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1500).optional(),
    })))));
    app.post('/orders/:publicId/tickets/:code/resale', limit('resale', 20), handle(async (c) => createResaleListing({
        order: await loadOrder(c), ticketCode: param(c, 'code'), ...await parseBody(c, z.object({ price: z.number().int().min(1).optional() })),
    })));
    app.delete('/orders/:publicId/resale/:listingId', limit('resale', 20), handle(async (c) => cancelResaleListing(await loadOrder(c), param(c, 'listingId'))));
    app.get('/orders/:publicId/tickets/:code/certificate', handle(async (c) => pdf(await generateCertificatePdf({ publicId: param(c, 'publicId'), ticketCode: param(c, 'code'), ...await credentials(c) }))));

    // ── Entrada individual ───────────────────────────────────────────────────
    app.get('/tickets/:code', handle(async (c) => {
        c.header('Cache-Control', 'no-store');
        return { ok: true, ...await getSingleTicketView(param(c, 'code'), c.req.query('token')) };
    }));
    app.get('/tickets/:code/pdf', handle(async (c) => pdf(await generatePublicTicketPdf({ ticketCode: param(c, 'code'), accessToken: c.req.query('token') }))));
    app.get('/tickets/:code/certificate', handle(async (c) => pdf(await generateCertificatePdf({ ticketCode: param(c, 'code'), accessToken: c.req.query('token') }))));
    app.post('/tickets/:code/transfer', limit('transfer', 10), handle(async (c) => transferPublicTicket({
        ticketCode: param(c, 'code'), accessToken: c.req.query('token') ?? null, authenticatedUserId: null,
        ...await parseBody(c, z.object({ toName: z.string().trim().min(2).max(160), toEmail: z.string().trim().email().max(255) })),
    })));

    // ── Asistentes de IA (solo lectura) ──────────────────────────────────────
    app.post('/mcp', limit('mcp', 120, 60_000), async (c) => {
        const body = await c.req.json().catch(() => undefined);
        if (body === undefined || Array.isArray(body)) return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Solicitud inválida' } }, 400);
        try {
            const response = await handleMcpRequest(body);
            return response ? c.json(response) : c.body(null, 202);
        } catch (error) {
            logger.error('[tickets-mcp]', error);
            return c.json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Error interno' } }, 500);
        }
    });
}

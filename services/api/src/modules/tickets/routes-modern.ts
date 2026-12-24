import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { listAccessRequests, resolveAccessRequests } from './access-requests.js';
import { listEventAddons, redeemOrderAddon, removeEventAddon, saveEventAddon } from './addons.js';
import { getEventFunnel } from './analytics.js';
import { draftEventWithAi } from './assistant.js';
import { sellAtBoxOffice, sendCourtesies } from './box-office.js';
import { createCampaign, listCampaigns } from './campaigns.js';
import { getCashlessSummary, moveWallet } from './cashless.js';
import { getOfflineManifest } from './checkin.js';
import { listAccountReviews, replyReview } from './community.js';
import { addEventDates } from './events.js';
import { createGiftCard, listGiftCards, setGiftCardActive } from './gift-cards.js';
import { listRefundRequests, resolveRefundRequest } from './refund-requests.js';
import { requireOwnedEvent } from './order-access.js';
import { handleTicketsError, parseBody, type TicketsWorkspaceContext, type TicketsWorkspaceHelpers } from './router-shared.js';
import type { TicketCapability } from './staff.js';

const uuid = z.string().uuid();
const key = z.string().trim().min(8).max(100);
const optionalEmail = z.string().trim().email().max(255).nullable().optional();

const addonSchema = z.object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional(),
    price: z.number().int().min(0).max(10_000_000),
    stock: z.number().int().min(0).max(200_000).nullable().optional(),
    maxPerOrder: z.number().int().min(1).max(100).optional(),
    ticketTypeIds: z.array(uuid).max(30).optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
});
const boxOfficeSchema = z.object({
    buyerName: z.string().trim().max(180).default('').transform((v) => v || 'Público general'),
    buyerEmail: z.preprocess((v) => (v === '' ? null : v), optionalEmail),
    buyerPhone: z.string().trim().max(40).nullable().optional(),
    paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'courtesy']),
    items: z.array(z.object({ ticketTypeId: uuid, quantity: z.number().int().min(1).max(200) })).min(1, 'Elige al menos una entrada.').max(20),
    addons: z.array(z.object({ addonId: uuid, quantity: z.number().int().min(1).max(200) })).max(30).optional(),
    seatIds: z.array(uuid).max(200).optional(),
    note: z.string().trim().max(500).nullable().optional(),
    idempotencyKey: key,
    admitNow: z.boolean().optional(),
});

export function mountModernTicketsRoutes(app: Hono, helpers: TicketsWorkspaceHelpers) {
    /** Resuelve sesión y permiso antes de ejecutar; en rutas de evento comprueba además que sea de la cuenta. */
    const guarded = (caps: TicketCapability[], run: (c: Context, ctx: TicketsWorkspaceContext, eventId: string) => Promise<object>) => async (c: Context) => {
        try {
            const ctx = await helpers.resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId') ?? '';
            await helpers.assertAnyCapability(ctx, caps, eventId || null);
            if (eventId) await requireOwnedEvent(ctx.accountId, eventId);
            return c.json(await run(c, ctx, eventId));
        } catch (error) {
            return handleTicketsError(c, error);
        }
    };
    const param = (c: Context, name: string) => c.req.param(name) ?? '';

    app.get('/events/:eventId/addons', guarded(['view_panel'], async (_c, _ctx, eventId) => ({ ok: true, addons: await listEventAddons(eventId) })));
    app.post('/events/:eventId/addons', guarded(['manage_events'], async (c, ctx, eventId) => ({
        ok: true, addon: await saveEventAddon({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, data: await parseBody(c, addonSchema) }),
    })));
    app.put('/events/:eventId/addons/:addonId', guarded(['manage_events'], async (c, ctx, eventId) => ({
        ok: true, addon: await saveEventAddon({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, addonId: param(c, 'addonId'), data: await parseBody(c, addonSchema) }),
    })));
    app.delete('/events/:eventId/addons/:addonId', guarded(['manage_events'], (c, ctx, eventId) => removeEventAddon(ctx.accountId, eventId, param(c, 'addonId'))));
    app.post('/events/:eventId/addons/redeem', guarded(['manage_access', 'manage_events'], async (c, ctx, eventId) => {
        const body = await parseBody(c, z.object({ orderAddonId: uuid, quantity: z.number().int().min(1).max(100).default(1) }));
        return redeemOrderAddon({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, ...body });
    }));

    app.post('/events/:eventId/dates', guarded(['manage_events'], async (c, ctx, eventId) => {
        const { dates } = await parseBody(c, z.object({ dates: z.array(z.object({ startsAt: z.string().datetime({ offset: true }), endsAt: z.string().datetime({ offset: true }) })).min(1).max(30) }));
        return addEventDates(ctx.accountId, ctx.user.id, eventId, dates);
    }));

    app.post('/events/:eventId/box-office', guarded(['manage_access', 'manage_events', 'manage_finance'], async (c, ctx, eventId) => {
        const data = await parseBody(c, boxOfficeSchema);
        // Regalar entradas requiere más permiso que cobrarlas.
        if (data.paymentMethod === 'courtesy') await helpers.assertAnyCapability(ctx, ['manage_events'], eventId);
        return sellAtBoxOffice({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, data });
    }));
    app.post('/events/:eventId/courtesies', guarded(['manage_events'], async (c, ctx, eventId) => {
        const { batchKey, ...data } = await parseBody(c, z.object({
            batchKey: key,
            ticketTypeId: uuid,
            note: z.string().trim().max(300).nullable().optional(),
            guests: z.array(z.object({ name: z.string().trim().min(2).max(160), email: z.string().trim().email('Hay un correo inválido en la lista.').max(255) })).min(1).max(200),
        }));
        return sendCourtesies({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, data, batchKey });
    }));

    app.get('/refund-requests', guarded(['manage_finance', 'manage_events'], async (c, ctx) => ({ ok: true, requests: await listRefundRequests(ctx.accountId, c.req.query('eventId')) })));
    app.post('/refund-requests/:requestId/resolve', guarded(['manage_finance'], async (c, ctx) => {
        const body = await parseBody(c, z.object({ approve: z.boolean(), note: z.string().trim().max(500).nullable().optional(), asCredit: z.boolean().optional() }));
        return resolveRefundRequest({ accountId: ctx.accountId, actorUserId: ctx.user.id, requestId: param(c, 'requestId'), ...body });
    }));

    app.get('/campaigns', guarded(['manage_marketing', 'manage_events'], async (c, ctx) => ({ ok: true, campaigns: await listCampaigns(ctx.accountId, c.req.query('eventId')) })));
    app.post('/campaigns', guarded(['manage_marketing', 'manage_events'], async (c, ctx) => {
        const body = await parseBody(c, z.object({
            eventId: uuid,
            audience: z.enum(['all', 'admitted', 'not_admitted', 'subscribers']),
            subject: z.string().trim().min(3, 'Escribe un asunto.').max(160),
            body: z.string().trim().min(10, 'El mensaje es muy corto.').max(5000),
        }));
        return { ok: true, ...await createCampaign(ctx.accountId, ctx.user.id, body) };
    }));

    app.get('/gift-cards', guarded(['manage_finance', 'manage_marketing'], async (_c, ctx) => ({ ok: true, giftCards: await listGiftCards(ctx.accountId) })));
    app.post('/gift-cards', guarded(['manage_finance'], async (c, ctx) => ({
        ok: true, ...await createGiftCard(ctx.accountId, ctx.user.id, await parseBody(c, z.object({
            amount: z.number().int().min(500, 'El monto mínimo es $500.').max(10_000_000),
            recipientName: z.string().trim().max(160).nullable().optional(),
            recipientEmail: optionalEmail,
            note: z.string().trim().max(500).nullable().optional(),
            expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
            sendEmail: z.boolean().optional(),
        }))),
    })));
    app.patch('/gift-cards/:giftCardId', guarded(['manage_finance'], async (c, ctx) => {
        const { isActive } = await parseBody(c, z.object({ isActive: z.boolean() }));
        return { ok: true, giftCard: await setGiftCardActive(ctx.accountId, ctx.user.id, param(c, 'giftCardId'), isActive) };
    }));

    app.get('/reviews', guarded(['view_panel'], async (_c, ctx) => ({ ok: true, reviews: await listAccountReviews(ctx.accountId) })));
    app.post('/reviews/:reviewId/reply', guarded(['manage_marketing', 'manage_organizer'], async (c, ctx) => {
        const { reply } = await parseBody(c, z.object({ reply: z.string().trim().max(1000) }));
        return replyReview(ctx.accountId, param(c, 'reviewId'), reply);
    }));

    app.get('/events/:eventId/access-requests', guarded(['manage_events', 'manage_marketing'], async (_c, ctx, eventId) => ({ ok: true, requests: await listAccessRequests(ctx.accountId, eventId) })));
    app.post('/events/:eventId/access-requests/resolve', guarded(['manage_events', 'manage_marketing'], async (c, ctx, eventId) => {
        const body = await parseBody(c, z.object({ ids: z.array(uuid).min(1).max(200), approve: z.boolean() }));
        return resolveAccessRequests({ accountId: ctx.accountId, actorUserId: ctx.user.id, eventId, ...body });
    }));

    app.get('/events/:eventId/funnel', guarded(['manage_finance', 'manage_marketing', 'manage_events'], (_c, ctx, eventId) => getEventFunnel(ctx.accountId, eventId)));
    app.get('/events/:eventId/access/manifest', guarded(['manage_access', 'manage_events'], async (c, ctx, eventId) => {
        c.header('Cache-Control', 'no-store');
        return getOfflineManifest(ctx.accountId, eventId);
    }));

    app.get('/events/:eventId/cashless', guarded(['manage_finance', 'manage_events', 'manage_access'], (_c, ctx, eventId) => getCashlessSummary(ctx.accountId, eventId)));
    app.post('/events/:eventId/cashless', guarded(['manage_access', 'manage_events'], async (c, ctx, eventId) => {
        const body = await parseBody(c, z.object({
            qrPayload: z.string().trim().min(2).max(512),
            source: z.enum(['camera', 'manual']).default('camera'),
            movement: z.object({
                kind: z.enum(['load', 'charge', 'refund']),
                amount: z.number().int().min(1).max(5_000_000).optional(),
                method: z.enum(['cash', 'card']).nullable().optional(),
                description: z.string().trim().max(200).optional(),
                idempotencyKey: key,
            }).optional(),
        }));
        return moveWallet({ accountId: ctx.accountId, operatorUserId: ctx.user.id, eventId, ...body });
    }));

    app.post('/assistant/event-draft', guarded(['manage_events'], async (c) => {
        const body = await parseBody(c, z.object({
            prompt: z.string().trim().max(6000).optional(),
            image: z.object({ mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string().max(8_000_000, 'La imagen es muy pesada.') }).optional(),
        }).refine((v) => Boolean(v.prompt || v.image), 'Cuéntanos la idea o sube el afiche.'));
        return { ok: true, draft: await draftEventWithAi(body) };
    }));
}

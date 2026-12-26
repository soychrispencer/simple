import { INSIGHT_PERIODS } from '@simple/utils';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
    createTicketBillingCheckout,
    getWorkspaceBillingOverview,
    verifyAndActivateTicketBillingOrder,
} from './billing.js';
import {
    createOrganizerCoupon,
    createOrganizerPromoter,
    deleteOrganizerCoupon,
    deleteOrganizerPromoter,
    listOrganizerCoupons,
    listOrganizerPromoters,
    updateOrganizerCoupon,
    updateOrganizerPromoter,
} from './promotions.js';
import { ticketInsights } from './insights.js';
import {
    getEventSeatMap,
    listEventWaitlistEntries,
    notifyEventWaitlistEntries,
    saveEventSeatMap,
} from './seatmaps-and-waitlist.js';
import {
    assignTicketStaffMember,
    listTicketStaffMembers,
    removeTicketStaffMember,
} from './staff.js';
import {
    createTicketApiKey,
    createTicketWebhookEndpoint,
    deleteTicketWebhookEndpoint,
    dispatchTicketWebhookEvent,
    listTicketApiKeys,
    listTicketWebhookEndpoints,
    revokeTicketApiKey,
} from './transfers-and-webhooks.js';
import { handleTicketsError, type TicketsWorkspaceHelpers } from './router-shared.js';

export function mountGrowthTicketsRoutes(app: Hono, helpers: TicketsWorkspaceHelpers) {
    const { resolveWorkspaceContext, assertAnyCapability } = helpers;

    app.get('/coupons', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const coupons = await listOrganizerCoupons(ctx.accountId, c.req.query('eventId') || null);
            return c.json({ ok: true, coupons });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/coupons', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const schema = z.object({
                eventId: z.string().uuid().nullable().optional(),
                code: z.string().trim().min(3).max(40),
                description: z.string().trim().max(300).nullable().optional(),
                discountType: z.enum(['percent', 'fixed']),
                discountValue: z.number().int().positive(),
                maxUses: z.number().int().positive().nullable().optional(),
                minOrderAmount: z.number().int().min(0).optional(),
                applicableTicketTypeIds: z.array(z.string().uuid()).optional(),
                startsAt: z.string().datetime().nullable().optional(),
                endsAt: z.string().datetime().nullable().optional(),
                isActive: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de cupón inválidos.' }, 400);
            }
            const coupon = await createOrganizerCoupon(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, coupon }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.patch('/coupons/:couponId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const schema = z.object({
                code: z.string().trim().min(3).max(40).optional(),
                description: z.string().trim().max(300).nullable().optional(),
                discountType: z.enum(['percent', 'fixed']).optional(),
                discountValue: z.number().int().positive().optional(),
                maxUses: z.number().int().positive().nullable().optional(),
                minOrderAmount: z.number().int().min(0).optional(),
                applicableTicketTypeIds: z.array(z.string().uuid()).optional(),
                startsAt: z.string().datetime().nullable().optional(),
                endsAt: z.string().datetime().nullable().optional(),
                isActive: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }, 400);
            }
            const coupon = await updateOrganizerCoupon(ctx.accountId, ctx.user.id, c.req.param('couponId'), parsed.data);
            return c.json({ ok: true, coupon });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.delete('/coupons/:couponId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const result = await deleteOrganizerCoupon(ctx.accountId, ctx.user.id, c.req.param('couponId'));
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/insights', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const period = z.enum(INSIGHT_PERIODS).catch('month').parse(c.req.query('period'));
            const eventId = z.string().uuid().nullable().catch(null).parse(c.req.query('eventId') || null);
            return c.json({ ok: true, insights: await ticketInsights(ctx.accountId, period, eventId) });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/staff', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['view_panel']);
            const members = await listTicketStaffMembers(ctx.accountId);
            return c.json({ ok: true, members });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/staff', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const schema = z.object({
                email: z.string().trim().email(),
                role: z.enum(['organizer_admin', 'producer', 'finance', 'access', 'marketing']),
                eventId: z.string().uuid().nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de integrante inválidos.' }, 400);
            }
            const member = await assignTicketStaffMember({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                workspaceRole: ctx.role,
                payload: parsed.data,
            });
            return c.json({ ok: true, member }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.delete('/staff/:assignmentId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const result = await removeTicketStaffMember({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                workspaceRole: ctx.role,
                assignmentId: c.req.param('assignmentId'),
            });
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/promoters', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const promoters = await listOrganizerPromoters(ctx.accountId, c.req.query('eventId') || null);
            return c.json({ ok: true, promoters });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/promoters', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const schema = z.object({
                eventId: z.string().uuid(),
                name: z.string().trim().min(2).max(140),
                email: z.string().trim().email().nullable().optional(),
                code: z.string().trim().min(2).max(40),
                commissionType: z.enum(['percent', 'fixed']).nullable().optional(),
                commissionValue: z.number().int().min(0).optional(),
                isActive: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de promotor inválidos.' }, 400);
            }
            const promoter = await createOrganizerPromoter(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, promoter }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.patch('/promoters/:promoterId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const schema = z.object({
                name: z.string().trim().min(2).max(140).optional(),
                email: z.string().trim().email().nullable().optional(),
                code: z.string().trim().min(2).max(40).optional(),
                commissionType: z.enum(['percent', 'fixed']).nullable().optional(),
                commissionValue: z.number().int().min(0).optional(),
                isActive: z.boolean().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }, 400);
            }
            const promoter = await updateOrganizerPromoter(
                ctx.accountId,
                ctx.user.id,
                c.req.param('promoterId'),
                parsed.data,
            );
            return c.json({ ok: true, promoter });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.delete('/promoters/:promoterId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_marketing', 'manage_events']);
            const result = await deleteOrganizerPromoter(ctx.accountId, ctx.user.id, c.req.param('promoterId'));
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/billing', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['view_panel']);
            const billing = await getWorkspaceBillingOverview(ctx.accountId);
            return c.json(billing);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/billing/checkout', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer', 'manage_finance']);
            const schema = z.object({
                planId: z.enum(['event', 'pro', 'producer']),
                eventId: z.string().uuid().nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: 'Selecciona un plan válido.' }, 400);
            }
            const result = await createTicketBillingCheckout({
                accountId: ctx.accountId,
                userId: ctx.user.id,
                planId: parsed.data.planId,
                eventId: parsed.data.eventId ?? null,
                originHeader: c.req.header('origin') ?? null,
            });
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/billing/verify', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const schema = z.object({
                paymentOrderId: z.string().uuid(),
                mpPaymentId: z.string().trim().min(1).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: 'Identificador de orden inválido.' }, 400);
            }
            const result = await verifyAndActivateTicketBillingOrder({
                accountId: ctx.accountId,
                paymentOrderId: parsed.data.paymentOrderId,
                mpPaymentId: parsed.data.mpPaymentId ?? null,
            });
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId/seat-map', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['view_panel'], eventId);
            const seatMap = await getEventSeatMap(eventId);
            return c.json({ ok: true, seatMap });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.put('/events/:eventId/seat-map', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events'], eventId);
            const schema = z.object({
                name: z.string().trim().min(2).max(140),
                stageLabel: z.string().trim().max(80).optional(),
                sections: z
                    .array(
                        z.object({
                            id: z.string().min(1).max(60),
                            name: z.string().trim().min(1).max(80),
                            color: z.string().trim().min(3).max(30).default('#0E7490'),
                            rows: z.number().int().min(1).max(40),
                            cols: z.number().int().min(1).max(50),
                            ticketTypeId: z.string().uuid().nullable().optional(),
                        }),
                    )
                    .min(1)
                    .max(12),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Configuración de mapa inválida.' }, 400);
            }
            const seatMap = await saveEventSeatMap(ctx.accountId, ctx.user.id, eventId, parsed.data);
            return c.json({ ok: true, seatMap });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId/waitlist', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events', 'manage_marketing'], eventId);
            const entries = await listEventWaitlistEntries(ctx.accountId, eventId);
            return c.json({ ok: true, entries });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:eventId/waitlist/notify', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events', 'manage_marketing'], eventId);
            const res = await notifyEventWaitlistEntries({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                eventId,
            });
            return c.json(res);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/developers', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer', 'manage_events']);
            const [apiKeys, webhooks] = await Promise.all([
                listTicketApiKeys(ctx.accountId),
                listTicketWebhookEndpoints(ctx.accountId),
            ]);
            return c.json({
                ok: true,
                apiKeys,
                endpoints: webhooks.endpoints,
                deliveries: webhooks.deliveries,
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/developers/api-keys', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const schema = z.object({ name: z.string().trim().min(2).max(120) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Nombre inválido.' }, 400);
            const created = await createTicketApiKey(ctx.accountId, ctx.user.id, parsed.data.name);
            return c.json({ ok: true, ...created }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.delete('/developers/api-keys/:keyId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const result = await revokeTicketApiKey(ctx.accountId, ctx.user.id, c.req.param('keyId'));
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/developers/webhooks', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const schema = z.object({
                url: z.string().trim().url(),
                events: z.array(z.string().trim().min(1)).optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'URL de webhook inválida.' }, 400);
            const created = await createTicketWebhookEndpoint(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, ...created }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.delete('/developers/webhooks/:endpointId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const result = await deleteTicketWebhookEndpoint(ctx.accountId, ctx.user.id, c.req.param('endpointId'));
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/developers/webhooks/:endpointId/test', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const res = await dispatchTicketWebhookEvent({
                accountId: ctx.accountId,
                eventName: 'ping.test',
                onlyEndpointId: c.req.param('endpointId'),
                data: { message: 'SimpleTickets webhook test ping' },
            });
            return c.json({ ok: true, ...res });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });
}

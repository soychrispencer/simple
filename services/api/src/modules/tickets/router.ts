import { parseLimit } from '../../lib/query-params.js';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { isMercadoPagoOperatorOAuthConfigured } from '../mercadopago/operator-oauth.js';
import { optimizeImageForStorage } from '../media/image-optimize.js';
import { getStorageProvider } from '../../storage-providers/index.js';
import { assertTicketPlanAllows, verifyAndActivateTicketBillingOrder } from './billing.js';
import { verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import {
    cancelTicketEventWithRefunds,
    confirmManualBankTransferOrder,
    handleMercadoPagoTicketsWebhook,
    refundPaidTicketOrder,
} from './checkout-and-payments.js';
import { createEventAccessPoint, getEventAccessOverview, performAtomicTicketCheckin } from './checkin.js';
import {
    createOrganizerVenue,
    createTicketEvent,
    duplicateTicketEvent,
    getOrganizerEventDetail,
    listOrganizerEvents,
    listOrganizerVenues,
    updateTicketEvent,
} from './events.js';
import {
    createAccountOrganizerBrand,
    ensureDefaultTicketOrganizer,
    listAccountOrganizers,
    mapOrganizerToView,
    updateAccountOrganizerBrand,
    updateDefaultTicketOrganizer,
} from './organizers.js';
import { ticketInsights } from './insights.js';
import { exportEventAttendeesCsv, exportOrganizerSalesCsv } from './reports.js';
import { requireTicketCapability } from './staff.js';
import {
    getOrganizerSaleDetail,
    listEventAttendees,
    listOrganizerSales,
    resendOrderTicketsByOrganizer,
    voidSingleTicket,
} from './sales-and-attendees.js';
import {
    checkinSchema,
    createEventSchema,
    createTicketsWorkspaceHelpers,
    handleTicketsError,
    type TicketsRouterDeps,
    updateEventSchema,
    updateOrganizerSchema,
} from './router-shared.js';
import { mountGrowthTicketsRoutes } from './routes-growth.js';
import { mountModernTicketsRoutes } from './routes-modern.js';

export { createPublicTicketsRouter } from './routes-public.js';
export type { TicketsRouterDeps } from './router-shared.js';

export function createTicketsRouter(deps: TicketsRouterDeps) {
    const app = new Hono();

    // Webhook público autenticado por firma de Mercado Pago
    app.post('/payments/mercadopago/webhook', async (c) => {
        const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
        const result = await handleMercadoPagoTicketsWebhook({
            orderPublicId: c.req.query('order'),
            xSignature: c.req.header('x-signature'),
            xRequestId: c.req.header('x-request-id'),
            queryDataId: c.req.query('data.id') ?? c.req.query('id'),
            body,
        });
        return c.json({ ok: result.ok, message: result.message }, result.statusCode as 200);
    });

    // Webhook público SaaS para licencias/suscripciones SimpleTickets vía Core Mercado Pago
    app.post('/billing/webhook', async (c) => {
        try {
            const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
            const queryDataId = c.req.query('data.id') ?? c.req.query('id') ?? (typeof body?.data === 'object' && body.data ? String((body.data as any).id ?? '') : null);
            const sigOk = verifyMercadoPagoWebhookSignature({
                xSignature: c.req.header('x-signature') ?? undefined,
                xRequestId: c.req.header('x-request-id') ?? undefined,
                dataId: queryDataId ?? undefined,
            });
            if (!sigOk && process.env.NODE_ENV === 'production') {
                return c.json({ ok: false, error: 'Firma inválida.' }, 401);
            }
            const paymentOrderId = c.req.query('paymentOrderId');
            if (!paymentOrderId) {
                return c.json({ ok: true, ignored: true });
            }
            const res = await verifyAndActivateTicketBillingOrder({
                paymentOrderId,
                mpPaymentId: queryDataId,
            });
            return c.json(res);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    // Todo el panel privado exige sesión verificada y membresía en el espacio
    app.use('/*', deps.requireVerifiedSession);

    const workspaceHelpers = createTicketsWorkspaceHelpers(deps);
    const { resolveWorkspaceContext, assertAnyCapability } = workspaceHelpers;

    app.get('/overview', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const { user, accountId } = ctx;
            const permissions = await assertAnyCapability(ctx, ['view_panel']);
            const organizer = await ensureDefaultTicketOrganizer(accountId, user.id);
            const events = await listOrganizerEvents(accountId);
            const sales = permissions.capabilities.has('manage_finance') || permissions.capabilities.has('manage_events')
                ? await listOrganizerSales(accountId, { limit: 10 })
                : null;
            const month = sales ? await ticketInsights(accountId, 'month') : null;

            const blockers: string[] = [];
            if (!isMercadoPagoOperatorOAuthConfigured()) {
                blockers.push('Faltan credenciales OAuth de plataforma Mercado Pago (MP_OPERATOR_APP_ID / SECRET).');
            }
            if (!organizer.mpAccessToken && !organizer.acceptsBankTransfer) {
                blockers.push('Conecta Mercado Pago o activa la transferencia bancaria para cobrar entradas.');
            }
            if (process.env.NODE_ENV === 'production' && !process.env.MERCADO_PAGO_WEBHOOK_SECRET) {
                blockers.push('Falta MERCADO_PAGO_WEBHOOK_SECRET para validar notificaciones de pago.');
            }

            return c.json({
                ok: true,
                events,
                organizer: mapOrganizerToView(organizer),
                payment: { connected: Boolean(organizer.mpAccessToken), mpUserId: organizer.mpUserId },
                runtime: {
                    blockers,
                    readyForPaidSales: blockers.length === 0,
                },
                capabilities: [...permissions.capabilities],
                month,
                summary: sales?.summary ?? {
                    paidGross: 0,
                    providerFees: 0,
                    netCollected: 0,
                    refundedTotal: 0,
                    paidOrders: 0,
                    paidTickets: 0,
                    reviewOrders: 0,
                    unknownProviderFeeOrders: 0,
                },
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.patch('/organizer', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const parsed = updateOrganizerSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }, 400);
            }
            const updated = await updateDefaultTicketOrganizer(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, organizer: mapOrganizerToView(updated) });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    // Multi-marca organizadora (Productora)
    app.get('/organizers', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['view_panel']);
            const list = await listAccountOrganizers(ctx.accountId, ctx.user.id);
            return c.json({ ok: true, organizers: list.map(mapOrganizerToView) });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/organizers', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            await assertTicketPlanAllows(ctx.accountId, { kind: 'create_organizer_brand' });
            const parsed = updateOrganizerSchema.extend({
                displayName: z.string().trim().min(2).max(140),
            }).safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de marca inválidos.' }, 400);
            }
            const created = await createAccountOrganizerBrand(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, organizer: mapOrganizerToView(created) }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.patch('/organizers/:organizerId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_organizer']);
            const parsed = updateOrganizerSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }, 400);
            }
            const updated = await updateAccountOrganizerBrand(
                ctx.accountId,
                ctx.user.id,
                c.req.param('organizerId'),
                parsed.data,
            );
            return c.json({ ok: true, organizer: mapOrganizerToView(updated) });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/media/upload', bodyLimit({ maxSize: 10 * 1024 * 1024 }), async (c) => {
        try {
            const { user } = await resolveWorkspaceContext(c);
            const form = await c.req.formData();
            const file = form.get('file');
            if (!(file instanceof File)) {
                return c.json({ ok: false, error: 'Debes adjuntar una imagen válida.' }, 400);
            }
            if (!file.type.startsWith('image/')) {
                return c.json({ ok: false, error: 'Solo se permiten archivos de imagen.' }, 400);
            }
            const purposeRaw = String(form.get('purpose') || 'cover');
            const purpose = purposeRaw === 'logo' ? 'logo' : 'cover';
            const inputBuffer = Buffer.from(await file.arrayBuffer());
            const optimized = await optimizeImageForStorage(inputBuffer, purpose, file.name);
            const uploaded = await getStorageProvider().upload({
                file: optimized.buffer,
                fileName: optimized.fileName,
                mimeType: optimized.mimeType,
                fileType: 'image',
                userId: user.id,
            });
            return c.json({ ok: true, url: uploaded.publicUrl, fileId: uploaded.fileId });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/venues', async (c) => {
        try {
            const { accountId } = await resolveWorkspaceContext(c);
            const venues = await listOrganizerVenues(accountId);
            return c.json({ ok: true, venues });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/venues', async (c) => {
        try {
            const { accountId } = await resolveWorkspaceContext(c);
            const schema = z.object({
                name: z.string().trim().min(2).max(180),
                addressLine: z.string().trim().min(2).max(255),
                communeId: z.string().trim().max(60).nullable().optional(),
                communeName: z.string().trim().max(120).nullable().optional(),
                regionId: z.string().trim().max(60).nullable().optional(),
                regionName: z.string().trim().max(120).nullable().optional(),
                capacity: z.number().int().positive().nullable().optional(),
                accessNotes: z.string().trim().max(1000).nullable().optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Datos de recinto inválidos.' }, 400);
            const venue = await createOrganizerVenue(accountId, parsed.data);
            return c.json({ ok: true, venue });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events', async (c) => {
        try {
            const { accountId } = await resolveWorkspaceContext(c);
            const events = await listOrganizerEvents(accountId);
            return c.json({ ok: true, events });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_events']);
            const parsed = createEventSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de evento inválidos.' }, 400);
            }
            const event = await createTicketEvent(ctx.accountId, ctx.user.id, parsed.data);
            return c.json({ ok: true, event }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['view_panel'], eventId);
            const event = await getOrganizerEventDetail(ctx.accountId, eventId);
            if (!event) return c.json({ ok: false, error: 'Evento no encontrado.' }, 404);
            return c.json({ ok: true, event });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.patch('/events/:eventId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events'], eventId);
            const parsed = updateEventSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos inválidos.' }, 400);
            }
            const event = await updateTicketEvent(ctx.accountId, ctx.user.id, eventId, parsed.data);
            return c.json({ ok: true, event });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:eventId/duplicate', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events'], eventId);
            const event = await duplicateTicketEvent(ctx.accountId, ctx.user.id, eventId);
            return c.json({ ok: true, event }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:eventId/cancel', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_events'], eventId);
            const schema = z.object({
                reason: z.string().trim().min(3).max(500),
                confirm: z.literal(true),
                refundPaidOrders: z.boolean().default(true),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: 'Debes confirmar la cancelación e indicar el motivo.' }, 400);
            }
            if (parsed.data.refundPaidOrders) {
                await requireTicketCapability({
                    accountId: ctx.accountId,
                    userId: ctx.user.id,
                    workspaceRole: ctx.role,
                    eventId,
                    capability: 'manage_finance',
                });
            }
            const result = await cancelTicketEventWithRefunds({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                eventId,
                reason: parsed.data.reason,
                refundPaidOrders: parsed.data.refundPaidOrders,
            });
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/sales', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const res = await listOrganizerSales(ctx.accountId, {
                q: c.req.query('q'),
                status: (c.req.query('status') as any) || 'all',
                period: (c.req.query('period') as any) || 'all',
                eventId: c.req.query('eventId') || null,
                cursor: c.req.query('cursor') || null,
                limit: parseLimit(c.req.query('limit'), 30, 100),
            });
            return c.json(res);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/sales/export', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const exported = await exportOrganizerSalesCsv(ctx.accountId, {
                q: c.req.query('q'),
                status: (c.req.query('status') as any) || 'all',
                period: (c.req.query('period') as any) || 'all',
                eventId: c.req.query('eventId') || null,
            });
            return new Response(exported.csv, {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="${exported.filename}"`,
                    'Cache-Control': 'no-store',
                },
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/sales/:publicId', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const order = await getOrganizerSaleDetail(ctx.accountId, c.req.param('publicId'));
            if (!order) return c.json({ ok: false, error: 'Orden no encontrada.' }, 404);
            return c.json({ ok: true, order });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/sales/:publicId/resend', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const outcome = await resendOrderTicketsByOrganizer(ctx.accountId, ctx.user.id, c.req.param('publicId'));
            return c.json({ ok: true, deliveryStatus: outcome.status });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/sales/:publicId/confirm-transfer', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance', 'manage_events']);
            const result = await confirmManualBankTransferOrder({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                publicId: c.req.param('publicId'),
            });
            return c.json(result);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/sales/:publicId/refund', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_finance']);
            const schema = z.object({
                reason: z.string().trim().min(3).max(500),
                confirm: z.literal(true),
                asCredit: z.boolean().optional(),
                ticketIds: z.array(z.string().uuid()).max(500).optional(),
            });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Debes confirmar el reembolso e indicar un motivo.' }, 400);

            await refundPaidTicketOrder({
                accountId: ctx.accountId,
                actorUserId: ctx.user.id,
                publicId: c.req.param('publicId'),
                reason: parsed.data.reason,
                ticketIds: parsed.data.ticketIds,
                asCredit: parsed.data.asCredit,
            });
            const detail = await getOrganizerSaleDetail(ctx.accountId, c.req.param('publicId'));
            return c.json({ ok: true, order: detail, refund: { status: 'approved' } });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId/attendees', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_access', 'manage_events'], eventId);
            const res = await listEventAttendees(ctx.accountId, eventId, {
                q: c.req.query('q'),
                status: (c.req.query('status') as any) || 'all',
            });
            return c.json({ ok: true, ...res, nextCursor: null });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId/attendees/export', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_access', 'manage_events', 'manage_finance'], eventId);
            const exported = await exportEventAttendeesCsv(ctx.accountId, eventId, {
                q: c.req.query('q'),
                status: (c.req.query('status') as any) || 'all',
            });
            return new Response(exported.csv, {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="${exported.filename}"`,
                    'Cache-Control': 'no-store',
                },
            });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/tickets/:ticketId/void', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            await assertAnyCapability(ctx, ['manage_events', 'manage_finance']);
            const body = await c.req.json().catch(() => ({}));
            const reason = typeof body?.reason === 'string' ? body.reason : 'Anulada por el organizador';
            await voidSingleTicket(ctx.accountId, ctx.user.id, c.req.param('ticketId'), reason);
            return c.json({ ok: true });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.get('/events/:eventId/access/overview', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_access', 'manage_events'], eventId);
            const overview = await getEventAccessOverview(ctx.accountId, eventId);
            if (!overview) return c.json({ ok: false, error: 'Evento no encontrado.' }, 404);
            return c.json(overview);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:eventId/access-points', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_access', 'manage_events'], eventId);
            const schema = z.object({ name: z.string().trim().min(2).max(120) });
            const parsed = schema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) return c.json({ ok: false, error: 'Nombre de puerta inválido.' }, 400);
            const accessPoint = await createEventAccessPoint(ctx.accountId, eventId, parsed.data.name);
            if (!accessPoint) return c.json({ ok: false, error: 'Evento no encontrado.' }, 404);
            return c.json({ ok: true, accessPoint }, 201);
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    app.post('/events/:eventId/checkin', async (c) => {
        try {
            const ctx = await resolveWorkspaceContext(c);
            const eventId = c.req.param('eventId');
            await assertAnyCapability(ctx, ['manage_access', 'manage_events'], eventId);
            const parsed = checkinSchema.safeParse(await c.req.json().catch(() => null));
            if (!parsed.success) {
                return c.json({ ok: false, error: parsed.error.issues[0]?.message ?? 'Datos de escaneo inválidos.' }, 400);
            }
            const result = await performAtomicTicketCheckin({
                accountId: ctx.accountId,
                eventId,
                operatorUserId: ctx.user.id,
                payload: parsed.data,
            });
            return c.json({ ok: true, checkin: result });
        } catch (error) {
            return handleTicketsError(c, error);
        }
    });

    mountGrowthTicketsRoutes(app, workspaceHelpers);
    mountModernTicketsRoutes(app, workspaceHelpers);

    return app;
}

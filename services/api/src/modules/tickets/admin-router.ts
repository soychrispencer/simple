import { desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import type { DrizzleDb } from '../../db/index.js';
import { users } from '../../db/schema.js';
import {
    ticketAuditLogs,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketPaymentWebhookEvents,
    ticketPlanConfigs,
    ticketRefunds,
} from '../../db/schema/tickets.js';
import type { AppUser } from '../../lib/domain-types.js';
import { grantPilotTicketLicense } from './billing.js';
import type { TicketAdminOverviewResponse, TicketEventStatus } from '@simple/types';

export type AdminTicketsRouterDeps = {
    db: DrizzleDb;
    authUser: (c: any) => Promise<AppUser | null>;
    isAdminRole: (role: any) => boolean;
};

export function createAdminTicketsRouter(deps: AdminTicketsRouterDeps) {
    const { db, authUser, isAdminRole } = deps;
    const router = new Hono<{ Variables: { adminUser: AppUser } }>();

    router.use('*', async (c, next) => {
        const user = await authUser(c);
        if (!user || !isAdminRole(user.role)) {
            return c.json({ ok: false, error: 'Requiere permisos de administrador Simple.' }, 403);
        }
        c.set('adminUser', user);
        await next();
    });

    router.get('/overview', async (c) => {
        const [
            organizers,
            events,
            paidOrders,
            reviewOrders,
            webhookIncidents,
            refundRows,
            auditRows,
            planRows,
        ] = await Promise.all([
            // Nunca exponemos mpAccessToken / mpRefreshToken al frontend de SimpleAdmin
            db.select({
                id: ticketOrganizers.id,
                accountId: ticketOrganizers.accountId,
                slug: ticketOrganizers.slug,
                displayName: ticketOrganizers.displayName,
                contactEmail: ticketOrganizers.contactEmail,
                mpUserId: ticketOrganizers.mpUserId,
                hasMpToken: sql<boolean>`(${ticketOrganizers.mpAccessToken} IS NOT NULL AND ${ticketOrganizers.mpAccessToken} <> '')`,
                createdAt: ticketOrganizers.createdAt,
            }).from(ticketOrganizers).orderBy(desc(ticketOrganizers.createdAt)).limit(100),
            db.select().from(ticketEvents).orderBy(desc(ticketEvents.createdAt)).limit(100),
            db.select({
                id: ticketOrders.id,
                accountId: ticketOrders.accountId,
                eventId: ticketOrders.eventId,
                totalAmount: ticketOrders.totalAmount,
                platformFeeAmount: ticketOrders.platformFeeAmount,
            }).from(ticketOrders).where(eq(ticketOrders.status, 'paid')),
            db.select().from(ticketOrders)
                .where(inArray(ticketOrders.status, ['payment_review', 'refund_pending']))
                .orderBy(desc(ticketOrders.createdAt))
                .limit(30),
            db.select().from(ticketPaymentWebhookEvents)
                .where(inArray(ticketPaymentWebhookEvents.processingStatus, ['failed', 'ignored']))
                .orderBy(desc(ticketPaymentWebhookEvents.receivedAt))
                .limit(30),
            db.select().from(ticketRefunds)
                .where(inArray(ticketRefunds.status, ['pending', 'failed', 'review_required']))
                .orderBy(desc(ticketRefunds.requestedAt))
                .limit(30),
            db.select({
                id: ticketAuditLogs.id,
                accountId: ticketAuditLogs.accountId,
                eventId: ticketAuditLogs.eventId,
                entityType: ticketAuditLogs.entityType,
                entityId: ticketAuditLogs.entityId,
                action: ticketAuditLogs.action,
                metadata: ticketAuditLogs.metadata,
                createdAt: ticketAuditLogs.createdAt,
                actorEmail: users.email,
            })
                .from(ticketAuditLogs)
                .leftJoin(users, eq(ticketAuditLogs.actorUserId, users.id))
                .orderBy(desc(ticketAuditLogs.createdAt))
                .limit(40),
            db.select().from(ticketPlanConfigs),
        ]);

        const paidOrderIds = paidOrders.map((o) => o.id);
        const orderItems = paidOrderIds.length > 0
            ? await db.select({
                orderId: ticketOrderItems.orderId,
                quantity: ticketOrderItems.quantity,
            }).from(ticketOrderItems).where(inArray(ticketOrderItems.orderId, paidOrderIds))
            : [];

        const ticketsByOrder = new Map<string, number>();
        for (const item of orderItems) {
            ticketsByOrder.set(item.orderId, (ticketsByOrder.get(item.orderId) ?? 0) + item.quantity);
        }

        const organizerById = new Map(organizers.map((o) => [o.id, o]));
        const eventsByAccount = new Map<string, number>();
        for (const ev of events) {
            eventsByAccount.set(ev.accountId, (eventsByAccount.get(ev.accountId) ?? 0) + 1);
        }

        const paidOrdersByAccount = new Map<string, { count: number; gross: number }>();
        const eventStats = new Map<string, { tickets: number; gross: number }>();
        let paidGrossAmount = 0;
        let platformFeeAmount = 0;

        for (const order of paidOrders) {
            paidGrossAmount += order.totalAmount;
            platformFeeAmount += order.platformFeeAmount;

            const accStat = paidOrdersByAccount.get(order.accountId) ?? { count: 0, gross: 0 };
            accStat.count += 1;
            accStat.gross += order.totalAmount;
            paidOrdersByAccount.set(order.accountId, accStat);

            const evStat = eventStats.get(order.eventId) ?? { tickets: 0, gross: 0 };
            evStat.tickets += ticketsByOrder.get(order.id) ?? 0;
            evStat.gross += order.totalAmount;
            eventStats.set(order.eventId, evStat);
        }

        const incidents: TicketAdminOverviewResponse['incidents'] = [
            ...reviewOrders.map((o) => ({
                id: o.id,
                source: 'order_review' as const,
                reference: o.publicId,
                status: o.status,
                detail: `Orden $${o.totalAmount.toLocaleString('es-CL')} (${o.buyerEmail})`,
                createdAt: o.createdAt.toISOString(),
            })),
            ...refundRows.map((r) => ({
                id: r.id,
                source: 'refund' as const,
                reference: r.id,
                status: r.status,
                detail: r.lastError || r.reason,
                createdAt: r.requestedAt.toISOString(),
            })),
            ...webhookIncidents.map((w) => ({
                id: w.id,
                source: 'webhook' as const,
                reference: w.externalEventId ?? w.id,
                status: w.processingStatus,
                detail: w.errorMessage || `Webhook MP ${w.topic ?? 'sin tópico'}`,
                createdAt: w.receivedAt.toISOString(),
            })),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);

        const payload: TicketAdminOverviewResponse = {
            ok: true,
            metrics: {
                organizersCount: organizers.length,
                mpConnectedCount: organizers.filter((o) => o.hasMpToken).length,
                eventsCount: events.length,
                publishedEventsCount: events.filter((e) => e.status === 'published' || e.status === 'sold_out').length,
                paidOrdersCount: paidOrders.length,
                paidGrossAmount,
                platformFeeAmount,
                webhookIncidentsCount: webhookIncidents.length + reviewOrders.length,
                pendingRefundsCount: refundRows.length,
            },
            organizers: organizers.map((o) => {
                const stats = paidOrdersByAccount.get(o.accountId) ?? { count: 0, gross: 0 };
                return {
                    id: o.id,
                    accountId: o.accountId,
                    slug: o.slug,
                    displayName: o.displayName,
                    contactEmail: o.contactEmail ?? null,
                    mpConnected: Boolean(o.hasMpToken),
                    mpUserId: o.mpUserId ?? null,
                    eventsCount: eventsByAccount.get(o.accountId) ?? 0,
                    paidOrdersCount: stats.count,
                    paidGrossAmount: stats.gross,
                    createdAt: o.createdAt.toISOString(),
                };
            }),
            events: events.map((e) => {
                const stats = eventStats.get(e.id) ?? { tickets: 0, gross: 0 };
                return {
                    id: e.id,
                    slug: e.slug,
                    title: e.title,
                    organizerName: organizerById.get(e.organizerId)?.displayName ?? 'Organizador',
                    status: e.status as TicketEventStatus,
                    startsAt: e.startsAt.toISOString(),
                    venueName: e.venueName,
                    ticketsSold: stats.tickets,
                    grossRevenue: stats.gross,
                };
            }),
            incidents,
            auditLogs: auditRows.map((a) => ({
                id: a.id,
                accountId: a.accountId,
                eventId: a.eventId ?? null,
                entityType: a.entityType,
                entityId: a.entityId,
                action: a.action,
                actorEmail: a.actorEmail ?? null,
                createdAt: a.createdAt.toISOString(),
                metadata: (a.metadata ?? {}) as Record<string, unknown>,
            })),
            plans: planRows.map((p) => ({
                id: p.id,
                planId: p.planId,
                name: p.name,
                billingMode: p.billingMode,
                priceClp: p.priceClp,
                currency: p.currency,
                isHypothesis: p.isHypothesis,
                isActive: p.isActive,
                limits: p.limits,
            })),
        };

        return c.json(payload);
    });

    router.patch('/plans/:planId', async (c) => {
        const schema = z.object({
            priceClp: z.number().int().min(0).optional(),
            isActive: z.boolean().optional(),
            isHypothesis: z.boolean().optional(),
            limits: z.object({
                maxActiveEvents: z.number().int().positive().nullable().optional(),
                maxTicketTypesPerEvent: z.number().int().positive().nullable().optional(),
                maxStaffMembers: z.number().int().positive().nullable().optional(),
                maxAccessPointsPerEvent: z.number().int().positive().nullable().optional(),
                customBranding: z.boolean().optional(),
                couponsEnabled: z.boolean().optional(),
                promotersEnabled: z.boolean().optional(),
                csvExportEnabled: z.boolean().optional(),
            }).optional(),
        });
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Datos de plan inválidos.' }, 400);
        }

        const planId = c.req.param('planId');
        const [existing] = await db.select().from(ticketPlanConfigs).where(eq(ticketPlanConfigs.id, planId)).limit(1);
        if (!existing) {
            return c.json({ ok: false, error: 'Plan no encontrado.' }, 404);
        }

        const mergedLimits = parsed.data.limits
            ? { ...existing.limits, ...parsed.data.limits }
            : existing.limits;

        const [updated] = await db.update(ticketPlanConfigs).set({
            priceClp: parsed.data.priceClp ?? existing.priceClp,
            isActive: parsed.data.isActive ?? existing.isActive,
            isHypothesis: parsed.data.isHypothesis ?? existing.isHypothesis,
            limits: mergedLimits,
            updatedAt: new Date(),
        }).where(eq(ticketPlanConfigs.id, planId)).returning();

        return c.json({ ok: true, plan: updated });
    });

    router.post('/organizers/:accountId/grant-license', async (c) => {
        const schema = z.object({
            planId: z.enum(['event', 'pro', 'producer']),
            durationDays: z.number().int().positive().max(365).nullable().optional(),
        });
        const parsed = schema.safeParse(await c.req.json().catch(() => null));
        if (!parsed.success) {
            return c.json({ ok: false, error: 'Datos de licencia inválidos.' }, 400);
        }
        const adminUser = c.get('adminUser');
        const license = await grantPilotTicketLicense({
            accountId: c.req.param('accountId'),
            actorUserId: adminUser.id,
            planId: parsed.data.planId,
            durationDays: parsed.data.durationDays ?? null,
        });
        return c.json({ ok: true, license }, 201);
    });

    return router;
}

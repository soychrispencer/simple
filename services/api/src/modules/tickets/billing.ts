import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { paymentOrders, users } from '../../db/schema.js';
import {
    ticketEventLicenses,
    ticketEvents,
    ticketOrganizers,
    ticketPlanConfigs,
    ticketStaffAssignments,
} from '../../db/schema/tickets.js';
import {
    createCheckoutPreference,
    getPaymentById,
    isMercadoPagoConfigured,
} from '../mercadopago/service.js';
import { logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type {
    TicketAdminPlanConfigView,
    TicketBillingCheckoutResponse,
    TicketBillingOverviewResponse,
    TicketPlanId,
    TicketPlanLimitsConfig,
} from '@simple/types';

export type TicketEntitlementCheck =
    | { kind: 'publish_event'; requestedEventCapacity?: number | null }
    | { kind: 'create_organizer_brand' }
    | { kind: 'create_access_point'; currentAccessPointsForEvent: number }
    | { kind: 'assign_staff' }
    | { kind: 'create_coupon' }
    | { kind: 'create_promoter' }
    | { kind: 'export_csv' };

const PLAN_PRIORITY: Record<TicketPlanId, number> = {
    free: 0,
    event: 1,
    pro: 2,
    producer: 3,
};

const DEFAULT_FALLBACK_PLANS: TicketAdminPlanConfigView[] = [
    {
        id: 'fallback-free',
        planId: 'free',
        name: 'Free',
        billingMode: 'free',
        priceClp: 0,
        currency: 'CLP',
        isHypothesis: true,
        isActive: true,
        limits: {
            maxActiveEvents: 1,
            maxTicketsPerEvent: 200,
            maxAccessPointsPerEvent: 1,
            maxOrganizersPerAccount: 1,
            couponsEnabled: false,
            promotersEnabled: false,
            teamEnabled: false,
            csvExportEnabled: false,
            customBrandingEnabled: false,
            prioritySupport: false,
        },
    },
];

export async function loadTicketPlanConfigs(): Promise<TicketAdminPlanConfigView[]> {
    const rows = await db.select().from(ticketPlanConfigs);
    if (rows.length === 0) return DEFAULT_FALLBACK_PLANS;

    return rows
        .map((r) => ({
            id: r.id,
            planId: r.planId,
            name: r.name,
            billingMode: r.billingMode,
            priceClp: r.priceClp,
            currency: r.currency,
            isHypothesis: r.isHypothesis,
            isActive: r.isActive,
            limits: (r.limits ?? {}) as TicketPlanLimitsConfig,
        }))
        .sort((a, b) => (PLAN_PRIORITY[a.planId as TicketPlanId] ?? 99) - (PLAN_PRIORITY[b.planId as TicketPlanId] ?? 99));
}

export function computeEffectiveTicketPlan(input: {
    plans: TicketAdminPlanConfigView[];
    licenses: Array<{
        planId: string;
        eventId: string | null;
        status: string;
        expiresAt: Date | null;
    }>;
    now?: Date;
}): {
    activePlan: TicketAdminPlanConfigView;
    subscriptionExpiresAt: Date | null;
    availableEventLicenses: number;
    enforcementActive: boolean;
} {
    const now = input.now ?? new Date();
    const plansById = new Map(input.plans.map((p) => [p.planId, p]));
    const freePlan = plansById.get('free') ?? DEFAULT_FALLBACK_PLANS[0]!;

    let selectedPlan: TicketAdminPlanConfigView = freePlan;
    let subscriptionExpiresAt: Date | null = null;
    let availableEventLicenses = 0;

    for (const lic of input.licenses) {
        if (lic.status !== 'active') continue;
        if (lic.expiresAt && lic.expiresAt <= now) continue;

        if (lic.planId === 'event') {
            availableEventLicenses += 1;
            if (PLAN_PRIORITY[selectedPlan.planId as TicketPlanId] < PLAN_PRIORITY.event) {
                selectedPlan = plansById.get('event') ?? selectedPlan;
            }
            continue;
        }

        if (lic.planId === 'pro' || lic.planId === 'producer') {
            const candidate = plansById.get(lic.planId);
            if (candidate && PLAN_PRIORITY[candidate.planId as TicketPlanId] > PLAN_PRIORITY[selectedPlan.planId as TicketPlanId]) {
                selectedPlan = candidate;
                subscriptionExpiresAt = lic.expiresAt ?? null;
            }
        }
    }

    const enforcementActive =
        process.env.SIMPLE_TICKETS_ENFORCE_PLANS === 'true' || freePlan.isHypothesis === false;

    return {
        activePlan: selectedPlan,
        subscriptionExpiresAt,
        availableEventLicenses,
        enforcementActive,
    };
}

export function evaluateTicketPlanLimit(
    limits: TicketPlanLimitsConfig,
    usage: {
        activeEvents: number;
        organizersCount: number;
        staffCount: number;
        availableEventLicenses: number;
    },
    check: TicketEntitlementCheck,
): { allowed: boolean; reason?: string } {
    switch (check.kind) {
        case 'publish_event': {
            if (
                limits.maxTicketsPerEvent != null
                && check.requestedEventCapacity != null
                && check.requestedEventCapacity > limits.maxTicketsPerEvent
            ) {
                return {
                    allowed: false,
                    reason: `Tu plan actual permite hasta ${limits.maxTicketsPerEvent} entradas por evento. Activa un plan Evento, Pro o Productora para ampliar la capacidad.`,
                };
            }
            const maxEvents = limits.maxActiveEvents;
            if (maxEvents != null) {
                const effectiveAllowance = maxEvents + usage.availableEventLicenses;
                if (usage.activeEvents >= effectiveAllowance) {
                    return {
                        allowed: false,
                        reason: `Alcanzaste el máximo de ${effectiveAllowance} evento(s) activo(s) de tu plan. Activa una licencia por evento o pasa a Pro.`,
                    };
                }
            }
            return { allowed: true };
        }
        case 'create_organizer_brand': {
            const maxBrands = limits.maxOrganizersPerAccount ?? 1;
            if (usage.organizersCount >= maxBrands) {
                return {
                    allowed: false,
                    reason: `Tu plan permite hasta ${maxBrands} marca(s) organizadora(s). Pasa al plan Productora para gestionar múltiples marcas.`,
                };
            }
            return { allowed: true };
        }
        case 'create_access_point': {
            if (limits.maxAccessPointsPerEvent != null && check.currentAccessPointsForEvent >= limits.maxAccessPointsPerEvent) {
                return {
                    allowed: false,
                    reason: `Tu plan permite hasta ${limits.maxAccessPointsPerEvent} puerta(s) de acceso por evento.`,
                };
            }
            return { allowed: true };
        }
        case 'assign_staff': {
            if (limits.teamEnabled === false) {
                return {
                    allowed: false,
                    reason: 'La gestión de equipo y roles granulares está disponible desde el plan Pro.',
                };
            }
            if (limits.maxStaffMembers != null && usage.staffCount >= limits.maxStaffMembers) {
                return {
                    allowed: false,
                    reason: `Alcanzaste el límite de ${limits.maxStaffMembers} colaboradores en tu plan.`,
                };
            }
            return { allowed: true };
        }
        case 'create_coupon': {
            if (limits.couponsEnabled === false) {
                return {
                    allowed: false,
                    reason: 'Los cupones promocionales están disponibles desde el plan Evento o Pro.',
                };
            }
            return { allowed: true };
        }
        case 'create_promoter': {
            if (limits.promotersEnabled === false) {
                return {
                    allowed: false,
                    reason: 'La gestión de promotores y links de atribución está disponible en el plan Productora.',
                };
            }
            return { allowed: true };
        }
        case 'export_csv': {
            if (limits.csvExportEnabled === false) {
                return {
                    allowed: false,
                    reason: 'La exportación CSV está disponible desde el plan Evento o Pro.',
                };
            }
            return { allowed: true };
        }
        default:
            return { allowed: true };
    }
}

export async function getWorkspaceBillingOverview(accountId: string): Promise<TicketBillingOverviewResponse> {
    const [plans, rawLicenses, eventRows, organizerRows, staffRows] = await Promise.all([
        loadTicketPlanConfigs(),
        db.select({
            license: ticketEventLicenses,
            eventTitle: ticketEvents.title,
        })
            .from(ticketEventLicenses)
            .leftJoin(ticketEvents, eq(ticketEventLicenses.eventId, ticketEvents.id))
            .where(eq(ticketEventLicenses.accountId, accountId))
            .orderBy(desc(ticketEventLicenses.grantedAt)),
        db.select({ id: ticketEvents.id, status: ticketEvents.status })
            .from(ticketEvents)
            .where(and(
                eq(ticketEvents.accountId, accountId),
                inArray(ticketEvents.status, ['published', 'sales_paused', 'scheduled', 'sold_out']),
            )),
        db.select({ id: ticketOrganizers.id })
            .from(ticketOrganizers)
            .where(eq(ticketOrganizers.accountId, accountId)),
        db.select({ id: ticketStaffAssignments.id })
            .from(ticketStaffAssignments)
            .where(eq(ticketStaffAssignments.accountId, accountId)),
    ]);

    const resolved = computeEffectiveTicketPlan({
        plans,
        licenses: rawLicenses.map((r) => r.license),
    });

    return {
        ok: true,
        enforcementActive: resolved.enforcementActive,
        activePlanId: resolved.activePlan.planId as TicketPlanId,
        activePlanName: resolved.activePlan.name,
        activeBillingMode: resolved.activePlan.billingMode,
        subscriptionExpiresAt: resolved.subscriptionExpiresAt ? resolved.subscriptionExpiresAt.toISOString() : null,
        limits: resolved.activePlan.limits,
        usage: {
            activeEvents: eventRows.length,
            organizersCount: organizerRows.length,
            staffCount: staffRows.length,
        },
        availableEventLicenses: resolved.availableEventLicenses,
        plans,
        licenses: rawLicenses.map((row) => ({
            id: row.license.id,
            planId: row.license.planId,
            eventId: row.license.eventId ?? null,
            eventTitle: row.eventTitle ?? null,
            status: row.license.status,
            grantedAt: row.license.grantedAt.toISOString(),
            expiresAt: row.license.expiresAt ? row.license.expiresAt.toISOString() : null,
        })),
    };
}

export async function assertTicketPlanAllows(
    accountId: string,
    check: TicketEntitlementCheck,
): Promise<void> {
    const overview = await getWorkspaceBillingOverview(accountId);
    if (!overview.enforcementActive) return;

    const evaluation = evaluateTicketPlanLimit(
        overview.limits,
        {
            activeEvents: overview.usage.activeEvents,
            organizersCount: overview.usage.organizersCount,
            staffCount: overview.usage.staffCount,
            availableEventLicenses: overview.availableEventLicenses,
        },
        check,
    );

    if (!evaluation.allowed) {
        throw new TicketDomainError(
            evaluation.reason ?? 'Tu plan actual alcanzó el límite configurado.',
            'PLAN_LIMIT_REACHED',
            402,
        );
    }
}

export async function createTicketBillingCheckout(input: {
    accountId: string;
    userId: string;
    planId: 'event' | 'pro' | 'producer';
    eventId?: string | null;
    originHeader?: string | null;
}): Promise<TicketBillingCheckoutResponse> {
    const plans = await loadTicketPlanConfigs();
    const targetPlan = plans.find((p) => p.planId === input.planId && p.isActive);
    if (!targetPlan) {
        throw new TicketDomainError('El plan seleccionado no está disponible.', 'PLAN_NOT_FOUND', 404);
    }

    const [user] = await db.select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);
    if (!user?.email) {
        throw new TicketDomainError('No encontramos un correo asociado a tu cuenta.', 'USER_EMAIL_REQUIRED', 400);
    }

    const scopedEventId = input.eventId?.trim() || null;
    if (scopedEventId) {
        const [ev] = await db.select({ id: ticketEvents.id })
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, scopedEventId), eq(ticketEvents.accountId, input.accountId)))
            .limit(1);
        if (!ev) {
            throw new TicketDomainError('Evento no encontrado en este espacio.', 'EVENT_NOT_FOUND', 404);
        }
    }

    const [order] = await db.insert(paymentOrders).values({
        accountId: input.accountId,
        userId: input.userId,
        vertical: 'tickets',
        kind: targetPlan.billingMode === 'per_event' ? 'event_license' : 'subscription',
        title: `SimpleTickets Plan ${targetPlan.name}`,
        amount: String(targetPlan.priceClp),
        currency: targetPlan.currency || 'CLP',
        status: targetPlan.priceClp <= 0 ? 'approved' : 'pending',
        provider: targetPlan.priceClp <= 0 ? 'free' : 'mercadopago',
        metadata: {
            planId: targetPlan.planId,
            billingMode: targetPlan.billingMode,
            accountId: input.accountId,
            eventId: scopedEventId,
        },
        paidAt: targetPlan.priceClp <= 0 ? new Date() : null,
    }).returning();

    if (targetPlan.priceClp <= 0) {
        await grantTicketLicenseForPaymentOrderTx({
            accountId: input.accountId,
            planId: targetPlan.planId,
            billingMode: targetPlan.billingMode,
            paymentOrderId: order!.id,
            eventId: scopedEventId,
            actorUserId: input.userId,
        });
        return {
            ok: true,
            paymentOrderId: order!.id,
            checkoutUrl: null,
            activated: true,
        };
    }

    if (!isMercadoPagoConfigured()) {
        throw new TicketDomainError(
            'El checkout SaaS de Simple aún no tiene configurado MERCADO_PAGO_ACCESS_TOKEN en este entorno.',
            'MP_PLATFORM_NOT_CONFIGURED',
            503,
        );
    }

    const origin = (input.originHeader || resolveTicketsAppOrigin()).replace(/\/+$/, '');
    const apiBase = (process.env.API_BASE_URL || '').trim().replace(/\/+$/, '');
    const returnUrl = `${origin}/panel/planes?paymentOrderId=${encodeURIComponent(order!.id)}`;
    const notificationUrl = apiBase && (process.env.NODE_ENV !== 'production' || apiBase.startsWith('https://'))
        ? `${apiBase}/api/tickets/billing/webhook?paymentOrderId=${encodeURIComponent(order!.id)}`
        : undefined;

    const pref = await createCheckoutPreference({
        externalReference: order!.id,
        title: `SimpleTickets — Plan ${targetPlan.name}`,
        description: targetPlan.billingMode === 'per_event'
            ? 'Licencia individual por evento SimpleTickets'
            : 'Suscripción mensual SimpleTickets (0% comisión por entrada)',
        amount: targetPlan.priceClp,
        currencyId: targetPlan.currency || 'CLP',
        payerEmail: user.email,
        payerName: user.name || undefined,
        backUrls: {
            success: returnUrl,
            failure: returnUrl,
            pending: returnUrl,
        },
        metadata: {
            vertical: 'tickets',
            paymentOrderId: order!.id,
            planId: targetPlan.planId,
            accountId: input.accountId,
        },
        notificationUrl,
        expiresAt: new Date(Date.now() + 60 * 60_000),
    });

    const checkoutUrl = (process.env.MERCADO_PAGO_ACCESS_TOKEN || '').startsWith('TEST-')
        ? (pref.sandboxInitPoint || pref.initPoint)
        : (pref.initPoint || pref.sandboxInitPoint);

    await db.update(paymentOrders).set({
        providerOrderId: pref.id,
        returnUrl,
        webhookUrl: notificationUrl ?? null,
        updatedAt: new Date(),
    }).where(eq(paymentOrders.id, order!.id));

    return {
        ok: true,
        paymentOrderId: order!.id,
        checkoutUrl: checkoutUrl ?? null,
    };
}

async function grantTicketLicenseForPaymentOrderTx(input: {
    accountId: string;
    planId: string;
    billingMode: string;
    paymentOrderId: string;
    eventId: string | null;
    actorUserId: string | null;
}) {
    const existing = await db.select()
        .from(ticketEventLicenses)
        .where(eq(ticketEventLicenses.paymentOrderId, input.paymentOrderId))
        .limit(1);
    if (existing.length > 0) return existing[0]!;

    const now = new Date();
    const expiresAt = input.billingMode === 'monthly'
        ? new Date(now.getTime() + 30 * 86_400_000)
        : null;

    const [created] = await db.insert(ticketEventLicenses).values({
        accountId: input.accountId,
        eventId: input.eventId,
        planId: input.planId,
        paymentOrderId: input.paymentOrderId,
        status: 'active',
        grantedAt: now,
        expiresAt,
    }).returning();

    await logTicketAudit({
        accountId: input.accountId,
        eventId: input.eventId,
        actorUserId: input.actorUserId,
        entityType: 'license',
        entityId: created!.id,
        action: 'activate',
        metadata: {
            planId: input.planId,
            paymentOrderId: input.paymentOrderId,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
        },
    });

    return created!;
}

export async function verifyAndActivateTicketBillingOrder(input: {
    paymentOrderId: string;
    accountId?: string | null;
    mpPaymentId?: string | null;
}): Promise<{ ok: true; status: string; activated: boolean }> {
    const [order] = await db.select()
        .from(paymentOrders)
        .where(and(
            eq(paymentOrders.id, input.paymentOrderId),
            eq(paymentOrders.vertical, 'tickets'),
        ))
        .limit(1);

    if (!order) {
        throw new TicketDomainError('Orden de plan no encontrada.', 'BILLING_ORDER_NOT_FOUND', 404);
    }
    if (input.accountId && order.accountId !== input.accountId) {
        throw new TicketDomainError('No autorizado para verificar esta orden.', 'BILLING_FORBIDDEN', 403);
    }

    const meta = (order.metadata ?? {}) as Record<string, unknown>;
    const planId = typeof meta.planId === 'string' ? meta.planId : 'pro';
    const billingMode = typeof meta.billingMode === 'string' ? meta.billingMode : 'monthly';
    const scopedEventId = typeof meta.eventId === 'string' ? meta.eventId : null;
    const targetAccountId = order.accountId ?? input.accountId;

    if (!targetAccountId) {
        throw new TicketDomainError('La orden no tiene un espacio asociado.', 'BILLING_ACCOUNT_MISSING', 400);
    }

    if (order.status === 'approved') {
        await grantTicketLicenseForPaymentOrderTx({
            accountId: targetAccountId,
            planId,
            billingMode,
            paymentOrderId: order.id,
            eventId: scopedEventId,
            actorUserId: order.userId,
        });
        return { ok: true, status: 'approved', activated: true };
    }

    if (!input.mpPaymentId || !isMercadoPagoConfigured()) {
        return { ok: true, status: order.status, activated: false };
    }

    const payment = await getPaymentById(input.mpPaymentId);
    if (!payment) {
        return { ok: true, status: order.status, activated: false };
    }

    const mpStatus = String(payment.status ?? '').toLowerCase();
    const mpAmount = Math.round(Number(payment.transaction_amount ?? 0));
    const mpRef = String(payment.external_reference ?? '');

    if (mpRef && mpRef !== order.id) {
        throw new TicketDomainError('La referencia del pago no coincide con la orden del plan.', 'BILLING_REF_MISMATCH', 409);
    }

    if (mpStatus === 'approved' && mpAmount >= Math.round(Number(order.amount))) {
        await db.update(paymentOrders).set({
            status: 'approved',
            providerOrderId: String(payment.id),
            providerStatus: mpStatus,
            paidAt: new Date(),
            updatedAt: new Date(),
        }).where(eq(paymentOrders.id, order.id));

        await grantTicketLicenseForPaymentOrderTx({
            accountId: targetAccountId,
            planId,
            billingMode,
            paymentOrderId: order.id,
            eventId: scopedEventId,
            actorUserId: order.userId,
        });

        return { ok: true, status: 'approved', activated: true };
    }

    await db.update(paymentOrders).set({
        providerStatus: mpStatus || order.providerStatus,
        updatedAt: new Date(),
    }).where(eq(paymentOrders.id, order.id));

    return { ok: true, status: mpStatus || order.status, activated: false };
}

export async function grantPilotTicketLicense(input: {
    accountId: string;
    actorUserId: string;
    planId: 'event' | 'pro' | 'producer';
    durationDays?: number | null;
    eventId?: string | null;
}) {
    const now = new Date();
    const days = input.durationDays ?? (input.planId === 'event' ? null : 30);
    const expiresAt = days ? new Date(now.getTime() + days * 86_400_000) : null;

    const [created] = await db.insert(ticketEventLicenses).values({
        accountId: input.accountId,
        eventId: input.eventId ?? null,
        planId: input.planId,
        status: 'active',
        grantedAt: now,
        expiresAt,
    }).returning();

    await logTicketAudit({
        accountId: input.accountId,
        eventId: input.eventId ?? null,
        actorUserId: input.actorUserId,
        entityType: 'license',
        entityId: created!.id,
        action: 'admin_grant',
        metadata: {
            planId: input.planId,
            durationDays: days,
        },
    });

    return created!;
}

import { logger } from '@simple/logger';
import { parseLimit } from '../../lib/query-params.js';
import { Hono } from 'hono';
import { canManageAccountRole } from '../accounts/permissions.js';
import {
    buildMercadoPagoCheckoutBackUrls,
    isDevMercadoPagoPreapprovalId,
    mercadoPagoDevCheckoutFallbackAllowedForKind,
    mercadoPagoDevCheckoutFallbackEnabled,
    resolveMercadoPagoPreferenceCheckoutUrl,
} from '../mercadopago/checkout-helpers.js';
import { cancelPreapproval, getPaymentById, getPreapprovalById, verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import { defaultSerenataTrialEndsAt } from '../serenatas/plan-config.js';
import {
    filterCatalogPlans,
    isMarketplacePlanAvailableForAccount,
    normalizeCatalogSubscription,
    type MarketplaceAccountKind,
} from '../billing/plan-catalog.js';
import { loadCurrentSubscriptionFromDb, persistUserSubscription } from '../subscriptions/persist-db.js';
import { normalizeTrialEndsAtForDisplay } from '../billing/trial-config.js';
import { db } from '../../db/index.js';
import { serenataMusicians, serenataOwners } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { confirmPaymentFromProvider, findPaymentOrderByExternalReference } from './confirm-from-provider.js';
import { confirmSubscriptionFromPreapproval } from './confirm-subscription.js';
import { persistPaymentOrderToDb } from './persist.js';
import {
    agendaBusinessMonthlyChargeClp,
    countAgendaSeats,
    planAgendaProToBusinessUpgrade,
    type AgendaProToBusinessUpgrade,
} from '../agenda/business-upgrade.js';
import { listUserPaymentOrdersMerged } from './list-user-orders.js';
import { resolvePaymentProvider } from './resolve-provider.js';
import {
    getSubscriptionBillingCharge,
    localizePaidPlansForBilling,
} from '../billing/subscription-billing.js';
import {
    CHILE_VAT_RATE_BPS,
    isMarketplacePaidPromotionEnabled,
    isPlatformLaunchActive,
    type MarketplaceSubscriptionEntitlements,
} from '@simple/utils';

export type PaymentsRouterDeps = {
    authUser: (c: any) => Promise<any | null>;
    requireVerifiedSession: (c: any, next: () => Promise<void>) => Promise<Response | void>;
    parseVertical: (v: any) => any;
    isAdminRole: (role: any) => boolean;
    isMercadoPagoConfigured: () => boolean;
    // Subscription helpers
    getSubscriptionPlans: (vertical: any) => any[];
    getPaidSubscriptionPlan: (vertical: any, planId: any) => any | null;
    getCurrentSubscription: (userId: string, vertical: any, accountId?: string | null, billingProfileType?: 'provider' | 'musician') => any | null;
    getSubscriptionForAccount?: (accountId: string, vertical: any) => any | null;
    getActiveSubscriptionsForUser?: (userId: string, vertical: any) => any[];
    activeSubscriptionToResponse: (sub: any | null) => any;
    upsertActiveSubscription: (sub: any) => any;
    makeSubscriptionId: (vertical: any, planId: any) => string;
    activeSubscriptionsByUser: Map<string, any[]>;
    // Payment order helpers
    getPaymentOrdersForUser: (userId: string, opts?: any) => any[];
    upsertPaymentOrder: (order: any) => any;
    updatePaymentOrder: (userId: string, orderId: string, updater: (o: any) => any) => Promise<any>;
    listPaymentOrdersForUserFromDb?: (
        userId: string,
        options?: { vertical?: string; kind?: string; accountId?: string | null; limit?: number },
    ) => Promise<any[]>;
    listPaymentOrdersForAccountFromDb?: (
        accountId: string,
        options?: { vertical?: string; kind?: string; limit?: number },
    ) => Promise<any[]>;
    paymentOrderToResponse: (order: any) => any;
    makePaymentOrderId: (kind: any) => string;
    paymentOrdersByUser: Map<string, any[]>;
    /** Fallback DB cuando la orden no está en el Map (p. ej. tras reinicio de proceso). */
    findPaymentOrderByIdFromDb?: (orderId: string) => Promise<{ userId: string; order: { id: string; userId: string } } | null>;
    /** Hidrata orden completa desde PostgreSQL e inserta en el Map. */
    loadPaymentOrderFromDb?: (orderId: string) => Promise<Record<string, unknown> | null>;
    // MercadoPago
    createCheckoutPreference: (input: any) => Promise<any>;
    createPreapproval: (input: any) => Promise<any>;
    getPaymentById: (id: string) => Promise<any>;
    getPreapprovalById: (id: string) => Promise<any>;
    parseMercadoPagoPaymentStatus: (status: string) => any;
    parseMercadoPagoPreapprovalStatus: (status: string) => any;
    resolveMercadoPagoReturnUrl: (vertical: any, rawUrl: string) => string;
    ensureMercadoPagoSubscriptionReturnUrl: (vertical: any, rawUrl: string) => string;
    appendCheckoutParams: (url: string, params: Record<string, string>) => string;
    // Boost helpers (used in checkout/confirm)
    getBoostListingById: (vertical: any, listingId: string) => any | null;
    getBoostTargetById?: (vertical: any, targetType: import('../boost/types.js').BoostTargetType, targetId: string) => Promise<any | null>;
    inferBoostTargetType?: (vertical: any) => string;
    getBoostOrdersForUser: (userId: string) => any[];
    getBoostOrdersForAccount?: (accountId: string, vertical?: any, legacyPersonalOwnerUserId?: string) => any[];
    getBoostPlans: (vertical: any, section: any) => any[];
    parseBoostSection: (raw: any, vertical: any) => any;
    isBoostSectionAllowed: (vertical: any, section: any) => boolean;
    createBoostOrderRecord: (input: any) => { ok: boolean; order?: any; error?: string };
    insertBoostOrderRow?: (order: any, accountId?: string | null) => Promise<void>;
    countReservedSlots: (vertical: any, section: any) => number;
    sectionLabel: (section: any) => string;
    MAX_BOOST_SLOTS_PER_SECTION: number;
    // Advertising helpers
    getAdCampaignRecordForUser: (userId: string, id: string, accountId?: string | null, includeLegacyPersonal?: boolean) => Promise<any | null>;
    getAdvertisingPrice: (vertical: any, format: any, durationDays: any) => number;
    getAdPaymentStatusFromOrderStatus: (status: any) => any;
    normalizeAdCampaigns: (items: any[]) => any[];
    mapAdCampaignRow: (row: any) => any;
    adCampaignToResponse: (record: any) => any;
    AD_FORMAT_LABELS: Record<string, string>;
    db: any;
    tables: { adCampaigns: any };
    dbHelpers: { eq: any; and: any; isNull: any };
    // Admin
    listAdminUsersSnapshot: () => Promise<any[]>;
    // DB helpers for agenda subscriptions
    dbQuery: any;
    dbSql: any;
    tables2: { agendaProfessionalProfiles: any; serenataOwners: any; publicProfiles: any };
    schemas: {
        createCheckoutSchema: any;
        confirmCheckoutSchema: any;
    };
    /** Publicidad en Instagram/Facebook que publica Simple (módulo meta-ads). */
    metaAdsPayments?: {
        getTarget: (userId: string, campaignId: string) => Promise<any | null>;
        /** Aplica el saldo a favor y devuelve lo que queda por pagar. */
        prepare: (userId: string, campaignId: string) => Promise<{ ok: true; campaign: any; creditApplied: number; amountDue: number } | { ok: false; error: string; status: 404 | 409 | 503 }>;
        payWithCredit: (userId: string, campaignId: string) => Promise<any | null>;
        attachOrder: (campaignId: string, orderId: string) => Promise<void>;
        applyPaid: (userId: string, campaignId: string, orderId: string) => Promise<any | null>;
    };
    serenataPayments?: {
        getTarget: (userId: string, serenataId: string) => Promise<any | null>;
        attachOrder: (userId: string, serenataId: string, orderId: string) => Promise<any | null>;
        applyPaid: (userId: string, serenataId: string, orderId: string) => Promise<{ item: any; offersCount: number } | null>;
        markFailed: (userId: string, serenataId: string) => Promise<any | null>;
    };
    /** IDs de pago MP ya procesados por webhook (idempotencia en proceso). */
    processedMercadoPagoWebhookPaymentIds?: Set<string>;
    processedMercadoPagoWebhookPreapprovalIds?: Set<string>;
    getPrimaryAccountIdForUser: (userId: string) => Promise<string | null>;
    getPersonalAccountIdForUser?: (userId: string) => Promise<string | null>;
    getAccountMembershipsForUser: (userId: string) => any[];
    /** Membresía de DB, sin depender de la caché local de cuenta/roles. Sin accountId devuelve la membresía predeterminada actual. */
    getAccountMembershipFromDb?: (userId: string, accountId?: string) => Promise<{ accountId: string; role: string } | null>;
    isPersonalAccountForUser?: (userId: string, accountId: string) => boolean;
    getMarketplaceAccountBillingContext: (userId: string, vertical: 'autos' | 'propiedades', accountId?: string | null) => Promise<{
        accountId: string | null;
        accountName: string | null;
        isPersonal?: boolean;
        accountKind: MarketplaceAccountKind;
        role: string | null;
        memberCount: number;
        canManageBilling: boolean;
    }>;
    getAgendaAccountBillingContext: (userId: string, accountId?: string | null) => Promise<{
        accountId: string | null;
        accountName: string | null;
        isPersonal: boolean;
        accountKind: 'individual' | 'independent' | 'company';
        role: string | null;
        memberCount: number;
        canManageBilling: boolean;
    } | null>;
    getMarketplaceEntitlements: (
        user: { id: string; role?: string },
        vertical: 'autos' | 'propiedades',
        accountId: string | null,
        planId?: string,
    ) => Promise<MarketplaceSubscriptionEntitlements | null>;
    cancelActiveSubscriptionForUser: (userId: string, vertical: any, accountId?: string | null, billingProfileType?: 'provider' | 'musician') => void;
};

export function createPaymentsRouter(deps: PaymentsRouterDeps) {
    const app = new Hono();

    async function getAccountMembership(userId: string, accountId?: string) {
        if (deps.getAccountMembershipFromDb) {
            return deps.getAccountMembershipFromDb(userId, accountId);
        }
        const resolvedAccountId = accountId ?? await deps.getPrimaryAccountIdForUser(userId);
        return resolvedAccountId
            ? deps.getAccountMembershipsForUser(userId).find((item: any) => item.accountId === resolvedAccountId) ?? null
            : null;
    }

    async function createHostedCheckout(input: {
        orderId: string;
        title: string;
        description?: string;
        amount: number;
        currency: string;
        user: { email?: string | null; name?: string | null };
        successUrl: string;
        failureUrl: string;
        pendingUrl?: string;
        metadata: Record<string, unknown>;
    }): Promise<{
        providerOrderId: string | null;
        providerReferenceId: string | null;
        providerStatus: string;
        checkoutUrl: string | null;
    }> {
        const preference = await deps.createCheckoutPreference({
            externalReference: input.orderId,
            title: input.title,
            description: input.description,
            amount: input.amount,
            currencyId: input.currency,
            payerEmail: input.user.email ?? '',
            payerName: input.user.name ?? '',
            backUrls: {
                success: input.successUrl,
                failure: input.failureUrl,
                pending: input.pendingUrl ?? input.successUrl,
            },
            metadata: input.metadata,
        });
        return {
            providerOrderId: preference.id,
            providerReferenceId: null,
            providerStatus: 'created',
            checkoutUrl: resolveMercadoPagoPreferenceCheckoutUrl(preference),
        };
    }

    function subscriptionConfirmDeps() {
        return {
            getPaidSubscriptionPlan: deps.getPaidSubscriptionPlan,
            upsertActiveSubscription: deps.upsertActiveSubscription,
            makeSubscriptionId: deps.makeSubscriptionId,
            updatePaymentOrder: deps.updatePaymentOrder,
            getCurrentSubscription: deps.getCurrentSubscription,
            getPrimaryAccountIdForUser: deps.getPrimaryAccountIdForUser,
            getPersonalAccountIdForUser: deps.getPersonalAccountIdForUser,
            parseMercadoPagoPreapprovalStatus: deps.parseMercadoPagoPreapprovalStatus,
            cancelActiveSubscriptionForUser: deps.cancelActiveSubscriptionForUser,
        };
    }

    // ── Subscriptions ─────────────────────────────────────────────────────────

    app.get('/subscriptions/catalog', async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const rawVertical = c.req.query('vertical');
        const vertical = rawVertical === 'serenatas' ? 'serenatas' : deps.parseVertical(rawVertical);
        const requestedBillingProfileType = c.req.query('billingProfileType');
        if (vertical === 'serenatas' && requestedBillingProfileType && requestedBillingProfileType !== 'provider' && requestedBillingProfileType !== 'musician') {
            return c.json({ ok: false, error: 'Perfil de facturación no válido.' }, 400);
        }
        const serenataBillingProfileType = vertical === 'serenatas'
            ? requestedBillingProfileType === 'musician' ? 'musician' : 'provider'
            : undefined;
        const allPlans = deps.getSubscriptionPlans(vertical);
        const accountContext = (vertical === 'autos' || vertical === 'propiedades')
            ? await deps.getMarketplaceAccountBillingContext(user.id, vertical)
            : vertical === 'agenda'
                ? await deps.getAgendaAccountBillingContext(user.id)
            : null;
        const accountKind = accountContext?.accountKind ?? (vertical === 'autos' || vertical === 'propiedades' ? 'individual' : undefined);
        let plans = filterCatalogPlans(vertical, allPlans, accountKind);
        const subscriptionAccountId = vertical === 'serenatas'
            ? await deps.getPersonalAccountIdForUser?.(user.id) ?? null
            : await deps.getPrimaryAccountIdForUser(user.id);
        const accountBilledVertical = vertical === 'autos' || vertical === 'propiedades' || vertical === 'agenda';
        const canManageBilling = accountBilledVertical
            ? Boolean(accountContext?.canManageBilling)
            : true;
        let orderRecords: any[] = [];
        if (accountBilledVertical) {
            if (accountContext?.accountId && canManageBilling) {
                orderRecords = deps.getPaymentOrdersForUser(user.id, {
                    vertical,
                    kind: 'subscription',
                    accountId: accountContext.accountId,
                });
                try {
                    const fromDb = await deps.listPaymentOrdersForAccountFromDb?.(
                        accountContext.accountId,
                        { vertical, kind: 'subscription', limit: 100 },
                    ) ?? [];
                    const byId = new Map<string, any>();
                    for (const order of fromDb) byId.set(order.id, order);
                    for (const orderList of deps.paymentOrdersByUser.values()) {
                        for (const order of orderList) {
                            if (order.accountId !== accountContext.accountId || order.vertical !== vertical || order.kind !== 'subscription') continue;
                            const existing = byId.get(order.id);
                            if (!existing || order.updatedAt >= existing.updatedAt) byId.set(order.id, order);
                        }
                    }
                    orderRecords = [...byId.values()]
                        .sort((a, b) => b.createdAt - a.createdAt)
                        .slice(0, 100);
                } catch (error) {
                    logger.warn('[subscriptions/catalog] no se pudo cargar el historial de pagos de la cuenta', {
                        accountId: accountContext.accountId,
                        vertical,
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
            }
        } else if (vertical === 'serenatas') {
            // Provider billing history is owned by the person and may include
            // legacy orders recorded against an older workspace.
            orderRecords = await listUserPaymentOrdersMerged(deps, user.id, {
                vertical,
                kind: 'subscription',
                limit: 100,
            });
            orderRecords = orderRecords.filter((order: any) => (
                ((order.metadata as Record<string, unknown> | undefined)?.billingProfileType ?? 'provider')
                    === serenataBillingProfileType
            ));
        } else {
            orderRecords = deps.getPaymentOrdersForUser(user.id, {
                vertical,
                kind: 'subscription',
                accountId: subscriptionAccountId,
            });
        }
        const orders = orderRecords.map((order: any) => deps.paymentOrderToResponse(order));

        let currentSubscription: any = null;

        if (vertical === 'agenda') {
            try {
                const scopedProfile = accountContext?.accountId
                    ? await deps.dbQuery.agendaProfessionalProfiles.findFirst({
                        where: deps.dbHelpers.and(
                            deps.dbHelpers.eq(deps.tables2.agendaProfessionalProfiles.userId, user.id),
                            deps.dbHelpers.eq(deps.tables2.agendaProfessionalProfiles.accountId, accountContext.accountId),
                        ),
                    })
                    : null;
                const dbSub = await loadCurrentSubscriptionFromDb(user.id, 'agenda', accountContext?.accountId);
                if (dbSub && (dbSub.planSlug === 'pro' || dbSub.planSlug === 'pro_plus' || dbSub.planSlug === 'enterprise') && dbSub.status === 'active') {
                    const matchedPlan = plans.find((p: any) => p.id === dbSub.planSlug) ?? plans.find((p: any) => p.id === 'pro');
                    currentSubscription = {
                        id: dbSub.id,
                        accountId: dbSub.accountId,
                        vertical: 'agenda' as const,
                        planId: dbSub.planSlug,
                        billingCycle: dbSub.billingCycle,
                        planName: matchedPlan?.name ?? dbSub.planName ?? 'Pro',
                        priceMonthly: dbSub.priceMonthly,
                        currency: dbSub.currency,
                        features: dbSub.features,
                        status: 'active' as const,
                        providerStatus: dbSub.providerStatus ?? 'authorized',
                        startedAt: dbSub.startedAt.getTime(),
                        updatedAt: dbSub.updatedAt.getTime(),
                        planExpiresAt: dbSub.expiresAt?.getTime() ?? null,
                    };
                } else if (scopedProfile) {
                    const profile = scopedProfile;
                    const hasActivePro = (profile.plan === 'pro' || profile.plan === 'pro_plus')
                        && (!profile.planExpiresAt || profile.planExpiresAt >= new Date());
                    if (hasActivePro) {
                        const profilePlanId = profile.plan === 'pro_plus' ? 'pro_plus' : 'pro';
                        const matchedPlan = plans.find((p: any) => p.id === profilePlanId);
                        currentSubscription = {
                            id: `agenda-${profile.id}`,
                            accountId: profile.accountId ?? null,
                            vertical: 'agenda' as const,
                            planId: profilePlanId,
                            billingCycle: 'monthly' as const,
                            planName: matchedPlan?.name ?? (profilePlanId === 'pro_plus' ? 'Pro+' : 'Pro'),
                            priceMonthly: matchedPlan?.priceMonthly ?? 0,
                            currency: 'CLP',
                            features: matchedPlan?.features ?? [],
                            status: 'active' as const,
                            providerStatus: 'manual',
                            startedAt: profile.createdAt.getTime(),
                            updatedAt: profile.updatedAt.getTime(),
                            planExpiresAt: profile.planExpiresAt ? profile.planExpiresAt.getTime() : null,
                        };
                    } else {
                        const matchedPlan = plans.find((p: any) => p.id === 'free');
                        const isTrial = profile.plan !== 'pro' && profile.plan !== 'pro_plus'
                            && Boolean(profile.planExpiresAt && profile.planExpiresAt >= new Date());
                        currentSubscription = {
                            id: `agenda-${profile.id}`,
                            accountId: profile.accountId ?? null,
                            vertical: 'agenda' as const,
                            planId: 'free',
                            planName: isTrial ? 'Prueba Pro' : matchedPlan?.name ?? 'Gratis',
                            priceMonthly: 0,
                            currency: 'CLP',
                            features: matchedPlan?.features ?? [],
                            status: 'active' as const,
                            providerStatus: isTrial ? 'trial' : 'free',
                            startedAt: profile.createdAt.getTime(),
                            updatedAt: profile.updatedAt.getTime(),
                            planExpiresAt: profile.planExpiresAt?.getTime() ?? null,
                        };
                    }
                }
            } catch (dbErr) {
                logger.error('[subscriptions/catalog] agenda DB error:', dbErr);
                return c.json({ ok: false, error: 'Error al consultar el perfil de agenda. Verifica que las migraciones estén aplicadas.' }, 500);
            }
        } else if (vertical === 'serenatas') {
            try {
                const dbSub = await loadCurrentSubscriptionFromDb(
                    user.id,
                    'serenatas',
                    subscriptionAccountId,
                    { billingProfileType: serenataBillingProfileType },
                );
                if (dbSub && (dbSub.planSlug === 'pro' || dbSub.planSlug === 'enterprise') && dbSub.status === 'active') {
                    const matchedPlan = plans.find((p: any) => p.id === 'pro');
                    currentSubscription = {
                        id: dbSub.id,
                        accountId: dbSub.accountId,
                        vertical: 'serenatas' as const,
                        billingProfileType: serenataBillingProfileType,
                        planId: 'pro',
                        planName: matchedPlan?.name ?? dbSub.planName ?? 'Pro',
                        priceMonthly: dbSub.priceMonthly,
                        currency: dbSub.currency,
                        features: dbSub.features,
                        status: 'active' as const,
                        providerStatus: dbSub.providerStatus ?? 'authorized',
                        startedAt: dbSub.startedAt.getTime(),
                        updatedAt: dbSub.updatedAt.getTime(),
                        planExpiresAt: dbSub.expiresAt?.getTime() ?? null,
                    };
                }

                const billingProfile = serenataBillingProfileType === 'provider'
                    ? await deps.dbQuery.serenataOwners.findFirst({
                        where: deps.dbHelpers.eq(deps.tables2.serenataOwners.userId, user.id),
                    })
                    : await db.query.serenataMusicians.findFirst({
                        where: eq(serenataMusicians.userId, user.id),
                    });

                if (!currentSubscription && serenataBillingProfileType === 'provider' && billingProfile?.subscriptionStatus === 'active') {
                    const planId = 'pro';
                    const matchedPlan = plans.find((p: any) => p.id === planId);
                    currentSubscription = {
                        id: `serenatas-${billingProfile.id}`,
                        accountId: null,
                        billingProfileType: serenataBillingProfileType,
                        vertical: 'serenatas' as const,
                        planId,
                        planName: matchedPlan?.name ?? 'Pro',
                        priceMonthly: billingProfile.subscriptionPrice,
                        currency: 'CLP',
                        features: matchedPlan?.features ?? [],
                        status: 'active' as const,
                        providerStatus: 'manual',
                        startedAt: billingProfile.createdAt.getTime(),
                        updatedAt: billingProfile.updatedAt.getTime(),
                        planExpiresAt: null,
                    };
                } else if (!currentSubscription && billingProfile) {
                    let trialEndsAt = billingProfile.trialEndsAt;
                    if (!trialEndsAt) {
                        trialEndsAt = defaultSerenataTrialEndsAt(billingProfile.createdAt ?? new Date());
                        if (serenataBillingProfileType === 'provider') {
                            await db.update(serenataOwners)
                                .set({ trialEndsAt, updatedAt: new Date() })
                                .where(eq(serenataOwners.id, billingProfile.id));
                        } else {
                            await db.update(serenataMusicians)
                                .set({ trialEndsAt, updatedAt: new Date() })
                                .where(eq(serenataMusicians.id, billingProfile.id));
                        }
                    }
                    const matchedPlan = plans.find((p: any) => p.id === 'free');
                    const effectiveTrialEndsAt = normalizeTrialEndsAtForDisplay(
                        trialEndsAt,
                        billingProfile.createdAt,
                    );
                    const isExpired = effectiveTrialEndsAt < new Date();
                    currentSubscription = {
                        id: `serenatas-${billingProfile.id}`,
                        accountId: null,
                        billingProfileType: serenataBillingProfileType,
                        vertical: 'serenatas' as const,
                        planId: 'free',
                        planName: matchedPlan?.name ?? 'Prueba gratis',
                        priceMonthly: 0,
                        currency: 'CLP',
                        features: matchedPlan?.features ?? [],
                        status: isExpired ? 'expired' as const : 'active' as const,
                        providerStatus: 'trial',
                        startedAt: billingProfile.createdAt.getTime(),
                        updatedAt: billingProfile.updatedAt.getTime(),
                        planExpiresAt: effectiveTrialEndsAt.getTime(),
                    };
                }
            } catch (dbErr) {
                logger.error('[subscriptions/catalog] serenatas DB error:', dbErr);
                currentSubscription = deps.activeSubscriptionToResponse(
                    deps.getCurrentSubscription(user.id, vertical, subscriptionAccountId, serenataBillingProfileType),
                );
            }
        } else if (vertical === 'autos' || vertical === 'propiedades') {
            try {
                const accountId = accountContext?.accountId ?? null;
                const dbSub = await loadCurrentSubscriptionFromDb(user.id, vertical, accountId);
                if (dbSub && (dbSub.planSlug === 'pro' || dbSub.planSlug === 'enterprise') && dbSub.status === 'active') {
                    const matchedPlan = plans.find((p: any) => p.id === dbSub.planSlug) ?? plans.find((p: any) => p.id === 'pro');
                    currentSubscription = {
                        id: dbSub.id,
                        accountId: dbSub.accountId,
                        vertical,
                        planId: dbSub.planSlug,
                        billingCycle: dbSub.billingCycle,
                        planName: matchedPlan?.name ?? dbSub.planName ?? 'Pro',
                        priceMonthly: dbSub.priceMonthly,
                        currency: dbSub.currency,
                        features: dbSub.features,
                        status: 'active' as const,
                        providerStatus: dbSub.providerStatus ?? 'authorized',
                        startedAt: dbSub.startedAt.getTime(),
                        updatedAt: dbSub.updatedAt.getTime(),
                        planExpiresAt: dbSub.expiresAt?.getTime() ?? null,
                    };
                } else {
                    currentSubscription = deps.activeSubscriptionToResponse(
                        deps.getCurrentSubscription(user.id, vertical, accountId),
                    );
                }
            } catch (dbErr) {
                logger.error('[subscriptions/catalog] marketplace DB error:', dbErr);
                currentSubscription = deps.activeSubscriptionToResponse(
                    deps.getCurrentSubscription(user.id, vertical, accountContext?.accountId ?? null),
                );
            }
        } else {
            try {
                const dbSub = await loadCurrentSubscriptionFromDb(
                    user.id,
                    vertical,
                    subscriptionAccountId,
                    vertical === 'serenatas' ? { billingProfileType: serenataBillingProfileType } : undefined,
                );
                if (dbSub) {
                    currentSubscription = {
                        id: dbSub.id,
                        accountId: dbSub.accountId,
                        vertical: dbSub.vertical,
                        billingProfileType: dbSub.billingProfileType,
                        planId: dbSub.planSlug,
                        billingCycle: dbSub.billingCycle,
                        planName: dbSub.planName,
                        priceMonthly: dbSub.priceMonthly,
                        currency: dbSub.currency,
                        features: dbSub.features,
                        status: 'active' as const,
                        providerStatus: dbSub.providerStatus ?? 'authorized',
                        startedAt: dbSub.startedAt.getTime(),
                        updatedAt: dbSub.updatedAt.getTime(),
                    };
                } else {
                    currentSubscription = deps.activeSubscriptionToResponse(
                        deps.getCurrentSubscription(user.id, vertical, subscriptionAccountId, serenataBillingProfileType),
                    );
                }
            } catch (dbErr) {
                logger.error(`[subscriptions/catalog] DB error for ${vertical}`, dbErr);
                currentSubscription = deps.activeSubscriptionToResponse(
                    deps.getCurrentSubscription(user.id, vertical, subscriptionAccountId, serenataBillingProfileType),
                );
            }
        }

        currentSubscription = normalizeCatalogSubscription(vertical, currentSubscription, allPlans);
        const activePlanId = currentSubscription?.planId;
        if (activePlanId && !plans.some((plan: any) => plan.id === activePlanId)) {
            const activePlan = allPlans.find((plan: any) => plan.id === activePlanId);
            if (activePlan) plans = [...plans, activePlan];
        }
        const freePlan = plans.find((plan: any) => plan.id === 'free') ?? null;
        const paidPlans = plans.filter((plan: any) => plan.id !== 'free');

        const paymentProvider = resolvePaymentProvider(user.residenceCountryCode);
        const launchMode = isPlatformLaunchActive(vertical);
        const entitlements = (vertical === 'autos' || vertical === 'propiedades')
            ? await deps.getMarketplaceEntitlements(
                user,
                vertical,
                accountContext?.accountId ?? null,
                currentSubscription?.planId,
            ) ?? null
            : null;
        const checkoutEnabled = !launchMode && (
            deps.isMercadoPagoConfigured()
            || (process.env.NODE_ENV !== 'production' && mercadoPagoDevCheckoutFallbackEnabled())
        );

        return c.json({
            ok: true,
            vertical,
            paymentProvider,
            billingCountryCode: (user.residenceCountryCode ?? 'CL').trim().toUpperCase(),
            checkoutEnabled,
            launchMode,
            mercadoPagoEnabled: deps.isMercadoPagoConfigured(),
            accountContext,
            entitlements,
            plans: localizePaidPlansForBilling(
                paymentProvider,
                vertical as import('../../lib/domain-types.js').PaymentVerticalType,
                paidPlans as import('../../lib/domain-types.js').PaidSubscriptionPlanRecord[],
            ),
            freePlan,
            currentSubscription,
            orders: accountContext && !accountContext.canManageBilling ? [] : orders,
        });
    });

    app.post('/subscriptions/cancel', deps.requireVerifiedSession, async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const payload = await c.req.json().catch(() => null);
        const parsedVertical = deps.parseVertical(payload?.vertical);
        if (parsedVertical !== 'autos' && parsedVertical !== 'propiedades') {
            return c.json({ ok: false, error: 'Producto no válido para esta cancelación.' }, 400);
        }
        const vertical: 'autos' | 'propiedades' = parsedVertical;
        const membership = await getAccountMembership(user.id);
        const accountId = membership?.accountId ?? null;
        if (!accountId || !canManageAccountRole(membership?.role)) {
            return c.json({ ok: false, error: 'Solo quien administra este espacio puede cambiar su plan.' }, 403);
        }

        const billingContext = await deps.getMarketplaceAccountBillingContext(user.id, vertical, accountId);
        if (!billingContext?.canManageBilling || billingContext.accountId !== accountId) {
            return c.json({ ok: false, error: 'No tienes permiso para administrar el plan de este espacio.' }, 403);
        }

        let subscription;
        try {
            subscription = await loadCurrentSubscriptionFromDb(user.id, vertical, accountId);
        } catch (error) {
            logger.error('[subscriptions/cancel] no se pudo cargar la suscripción:', error);
            return c.json({ ok: false, error: 'No pudimos consultar el plan de este espacio.' }, 500);
        }
        if (!subscription || !['pro', 'pro_plus', 'enterprise'].includes(subscription.planSlug)) {
            return c.json({ ok: false, error: 'Este espacio no tiene una suscripción pagada activa para cancelar.' }, 400);
        }

        const providerSubscriptionId = subscription.providerSubscriptionId;
        const isManualSubscription = providerSubscriptionId?.startsWith('admin-manual-') ?? false;
        const isPreviouslyCancelled = providerSubscriptionId?.startsWith('cancelled-') ?? false;
        if (
            providerSubscriptionId
            && !isDevMercadoPagoPreapprovalId(providerSubscriptionId)
            && !isManualSubscription
            && !isPreviouslyCancelled
        ) {
            try {
                await cancelPreapproval(providerSubscriptionId);
            } catch (error) {
                logger.warn('[subscriptions/cancel] no se pudo cancelar el cobro en Mercado Pago:', { error: error instanceof Error ? error.message : String(error) });
                return c.json({
                    ok: false,
                    error: 'No pudimos cancelar el cobro en Mercado Pago. Intenta de nuevo o contacta soporte.',
                }, 502);
            }
        }

        try {
            await persistUserSubscription({
                userId: user.id,
                accountId: subscription.accountId ?? accountId,
                vertical,
                planSlug: subscription.planSlug as 'pro' | 'pro_plus' | 'enterprise',
                billingCycle: subscription.billingCycle,
                providerSubscriptionId: providerSubscriptionId ?? `cancelled-${subscription.id}`,
                providerStatus: 'cancelled',
                status: 'cancelled',
            });
            deps.cancelActiveSubscriptionForUser(user.id, vertical, subscription.accountId ?? accountId);
        } catch (error) {
            logger.error('[subscriptions/cancel] no se pudo guardar la cancelación:', error);
            return c.json({ ok: false, error: 'No pudimos actualizar el plan de este espacio.' }, 500);
        }

        return c.json({
            ok: true,
            message: 'El plan quedó cancelado y no se generarán nuevos cobros. Las publicaciones, los contactos y la configuración del espacio siguen guardados.',
        });
    });

    app.get('/subscriptions/admin/all', async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        if (!deps.isAdminRole(user.role)) return c.json({ ok: false, error: 'No autorizado' }, 403);

        const verticalFilter = c.req.query('vertical');
        const statusFilter = c.req.query('status');

        const allUsers = await deps.listAdminUsersSnapshot();
        const userMap = new Map(allUsers.map((u: any) => [u.id, u]));

        const results: any[] = [];

        for (const [userId, subs] of deps.activeSubscriptionsByUser.entries()) {
            const u = userMap.get(userId);
            for (const sub of subs) {
                if (verticalFilter && sub.vertical !== verticalFilter) continue;
                if (statusFilter && sub.status !== statusFilter) continue;
                const plan = deps.getSubscriptionPlans(sub.vertical).find((p: any) => p.id === sub.planId);
                results.push({
                    id: sub.id,
                    userId,
                    userName: u?.name ?? 'Usuario',
                    userEmail: u?.email ?? '',
                    vertical: sub.vertical,
                    planId: sub.planId,
                    planName: plan?.name ?? sub.planId,
                    status: sub.status,
                    providerStatus: sub.providerStatus ?? null,
                    startedAt: new Date(sub.startedAt).toISOString(),
                    expiresAt: null,
                    cancelledAt: null,
                });
            }
        }

        results.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());

        return c.json({ ok: true, subscriptions: results, total: results.length });
    });

    // ── Payments ──────────────────────────────────────────────────────────────

    app.get('/payments/orders', deps.requireVerifiedSession, async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const vertical = c.req.query('vertical')?.trim() || undefined;
        const kind = c.req.query('kind')?.trim() || undefined;
        const limit = parseLimit(c.req.query('limit'), 50, 100);
        let orders: any[];
        const accountBilledVertical = vertical === 'autos' || vertical === 'propiedades' || vertical === 'agenda';
        if (accountBilledVertical) {
            const membership = await getAccountMembership(user.id);
            const accountId = membership?.accountId ?? null;
            if (!accountId || !canManageAccountRole(membership?.role)) {
                return c.json({ ok: true, orders: [] });
            }

            const byId = new Map<string, any>();
            const fromDb = await deps.listPaymentOrdersForAccountFromDb?.(accountId, {
                vertical,
                kind,
                limit,
            }) ?? [];
            for (const order of fromDb) byId.set(order.id, order);
            if (deps.isPersonalAccountForUser?.(user.id, accountId)) {
                const legacyPersonalOrders = await listUserPaymentOrdersMerged(deps, user.id, {
                    vertical,
                    kind,
                    accountId: null,
                    limit,
                });
                for (const order of legacyPersonalOrders) byId.set(order.id, order);
            }
            for (const orderList of deps.paymentOrdersByUser.values()) {
                for (const order of orderList) {
                    if (order.accountId !== accountId || (vertical && order.vertical !== vertical) || (kind && order.kind !== kind)) continue;
                    const existing = byId.get(order.id);
                    if (!existing || order.updatedAt >= existing.updatedAt) byId.set(order.id, order);
                }
            }
            orders = [...byId.values()]
                .sort((a, b) => b.createdAt - a.createdAt)
                .slice(0, limit);
        } else {
            orders = await listUserPaymentOrdersMerged(deps, user.id, {
                vertical,
                kind,
                limit,
            });
        }

        return c.json({
            ok: true,
            orders: orders.map((order: any) => deps.paymentOrderToResponse(order)),
        });
    });

    app.get('/payments/orders/:orderId', deps.requireVerifiedSession, async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const orderId = c.req.param('orderId')?.trim();
        if (!orderId) return c.json({ ok: false, error: 'Orden inválida' }, 400);

        let order = deps.getPaymentOrdersForUser(user.id).find((item: any) => item.id === orderId);
        if (!order && deps.loadPaymentOrderFromDb) {
            const loaded = await deps.loadPaymentOrderFromDb(orderId);
            const loadedAccountId = typeof loaded?.accountId === 'string' ? loaded.accountId : null;
            const accountMembership = loadedAccountId
                ? await getAccountMembership(user.id, loadedAccountId)
                : null;
            const canManageAccountOrder = Boolean(
                canManageAccountRole(accountMembership?.role),
            );
            const individualSerenatasOrder = loaded?.vertical === 'serenatas';
            if (loaded && (loaded.userId === user.id || (!individualSerenatasOrder && canManageAccountOrder))) {
                order = deps.upsertPaymentOrder(loaded);
            }
        }
        if (!order) {
            return c.json({ ok: false, error: 'Orden no encontrada' }, 404);
        }

        if (order.vertical === 'serenatas' && order.userId !== user.id) {
            return c.json({ ok: false, error: 'Orden no encontrada' }, 404);
        }

        if (order.accountId && !(order.vertical === 'serenatas' && order.userId === user.id)) {
            const accountMembership = await getAccountMembership(user.id, order.accountId);
            if (!canManageAccountRole(accountMembership?.role)) {
                return c.json({ ok: false, error: 'Solo quien administra este espacio puede revisar sus pagos.' }, 403);
            }
        }

        return c.json({ ok: true, status: order.status, order: deps.paymentOrderToResponse(order) });
    });

    app.post('/payments/checkout', deps.requireVerifiedSession, async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const payload = await c.req.json().catch(() => null);
        const parsed = deps.schemas.createCheckoutSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, error: 'Payload inválido' }, 400);
        const checkoutData = parsed.data;
        let marketplaceBillingContext: Awaited<ReturnType<NonNullable<PaymentsRouterDeps['getMarketplaceAccountBillingContext']>>> | null = null;
        let agendaBillingContext: Awaited<ReturnType<NonNullable<PaymentsRouterDeps['getAgendaAccountBillingContext']>>> | null = null;
        let subscriptionAccountId: string | null = null;
        let subscriptionBillingProfileType: 'provider' | 'musician' | undefined;
        if (checkoutData.kind === 'subscription') {
            if (checkoutData.vertical === 'serenatas') {
                const [ownerProfile, musicianProfile] = await Promise.all([
                    db.query.serenataOwners.findFirst({ where: eq(serenataOwners.userId, user.id) }),
                    db.query.serenataMusicians.findFirst({ where: eq(serenataMusicians.userId, user.id) }),
                ]);
                subscriptionBillingProfileType = checkoutData.billingProfileType
                    ?? (ownerProfile ? 'provider' : musicianProfile ? 'musician' : 'provider');
                const selectedProfile = subscriptionBillingProfileType === 'provider' ? ownerProfile : musicianProfile;
                if (!selectedProfile) {
                    return c.json({
                        ok: false,
                        error: subscriptionBillingProfileType === 'provider'
                            ? 'Activa tu perfil de proveedor antes de contratar este plan.'
                            : 'Activa tu perfil de músico antes de contratar este plan.',
                    }, 403);
                }
                subscriptionAccountId = await deps.getPersonalAccountIdForUser?.(user.id) ?? null;
                if (!subscriptionAccountId) {
                    return c.json({ ok: false, error: 'No encontramos tu espacio personal para asociar el plan de SimpleSerenatas.' }, 409);
                }
            } else {
                const membership = await getAccountMembership(user.id);
                const accountId = membership?.accountId ?? null;
                subscriptionAccountId = accountId;
                if (!canManageAccountRole(membership?.role)) {
                    return c.json({ ok: false, error: 'Solo quien administra este espacio puede cambiar su plan.' }, 403);
                }
                if (checkoutData.vertical === 'autos' || checkoutData.vertical === 'propiedades') {
                    marketplaceBillingContext = await deps.getMarketplaceAccountBillingContext(user.id, checkoutData.vertical, accountId);
                    if (
                        !marketplaceBillingContext
                        || marketplaceBillingContext.accountId !== accountId
                        || !marketplaceBillingContext.canManageBilling
                    ) {
                        return c.json({ ok: false, error: 'No tienes permiso para administrar el plan de este espacio.' }, 403);
                    }
                } else if (checkoutData.vertical === 'agenda') {
                    agendaBillingContext = await deps.getAgendaAccountBillingContext(user.id, accountId);
                    if (
                        !agendaBillingContext
                        || agendaBillingContext.accountId !== accountId
                        || !agendaBillingContext.canManageBilling
                    ) {
                        return c.json({ ok: false, error: 'No tienes permiso para administrar el plan de este espacio.' }, 403);
                    }
                }
            }
        }
        const mercadoPagoConfigured = deps.isMercadoPagoConfigured();
        const allowDevCheckoutFallback = mercadoPagoDevCheckoutFallbackAllowedForKind(checkoutData.kind);
        if (!mercadoPagoConfigured && !allowDevCheckoutFallback) {
            return c.json({ ok: false, error: 'Mercado Pago no está configurado en el backend.' }, 503);
        }

        if (checkoutData.kind === 'subscription' && isPlatformLaunchActive(checkoutData.vertical)) {
            return c.json({
                ok: false,
                error: 'Los planes de suscripción estarán disponibles próximamente.',
            }, 403);
        }

        if (
            (checkoutData.kind === 'boost' || checkoutData.kind === 'advertising')
            && !isMarketplacePaidPromotionEnabled(checkoutData.vertical)
        ) {
            return c.json({
                ok: false,
                error: 'Los impulsos y la publicidad pagada de SimplePropiedades están pausados durante la etapa inicial.',
            }, 403);
        }

        try {
            if (checkoutData.kind === 'meta_ads') {
                if (!deps.metaAdsPayments) {
                    return c.json({ ok: false, error: 'La publicidad en redes no está disponible.' }, 503);
                }
                const prepared = await deps.metaAdsPayments.prepare(user.id, checkoutData.metaAds.campaignId);
                if (!prepared.ok) return c.json({ ok: false, error: prepared.error }, prepared.status);
                const campaign = prepared.campaign;
                if (campaign.vertical !== checkoutData.vertical) {
                    return c.json({ ok: false, error: 'La campaña no existe o no es tuya.' }, 404);
                }
                if (prepared.amountDue <= 0) {
                    // El saldo a favor cubre todo: no pasa por Mercado Pago.
                    const paid = await deps.metaAdsPayments.payWithCredit(user.id, campaign.id);
                    if (!paid) return c.json({ ok: false, error: 'No pudimos usar tu saldo. Intenta de nuevo.' }, 409);
                    return c.json({ ok: true, paidWithCredit: true, checkoutUrl: null, orderId: null });
                }
                const amountDue = prepared.amountDue;
                const vertical = checkoutData.vertical;
                const title = `Anuncio online · ${campaign.targetLabel}`.slice(0, 120);
                const returnUrl = deps.resolveMercadoPagoReturnUrl(vertical, checkoutData.returnUrl);
                const orderId = deps.makePaymentOrderId('meta_ads');
                const backUrls = buildMercadoPagoCheckoutBackUrls(deps.appendCheckoutParams, returnUrl, orderId, 'meta_ads');
                let checkout: Awaited<ReturnType<typeof createHostedCheckout>> | null = null;
                let checkoutUrl: string | null = null;
                try {
                    if (!mercadoPagoConfigured) throw new Error('Mercado Pago no está configurado en el backend.');
                    checkout = await createHostedCheckout({
                        orderId,
                        title,
                        description: `${campaign.durationDays} días · presupuesto $${Number(campaign.budgetClp).toLocaleString('es-CL')} + tarifa de servicio + IVA${prepared.creditApplied ? ` − saldo $${prepared.creditApplied.toLocaleString('es-CL')}` : ''}`,
                        amount: amountDue,
                        currency: 'CLP',
                        user,
                        successUrl: backUrls.success,
                        failureUrl: backUrls.failure,
                        pendingUrl: backUrls.pending,
                        metadata: { kind: 'meta_ads', vertical, campaignId: campaign.id },
                    });
                    checkoutUrl = checkout.checkoutUrl;
                } catch (error) {
                    if (process.env.NODE_ENV === 'production' || process.env.MERCADO_PAGO_DEV_CHECKOUT_FALLBACK === 'false') {
                        throw error;
                    }
                    const fallback = new URL(backUrls.success);
                    fallback.searchParams.set('payment_id', 'dev-approved');
                    checkoutUrl = fallback.toString();
                }
                await deps.metaAdsPayments.attachOrder(campaign.id, orderId);
                const order = deps.upsertPaymentOrder({
                    id: orderId,
                    accountId: campaign.accountId ?? null,
                    userId: user.id,
                    vertical,
                    kind: 'meta_ads',
                    title,
                    amount: amountDue,
                    currency: 'CLP',
                    status: 'pending',
                    providerStatus: checkout?.providerStatus ?? 'dev_fallback',
                    providerReferenceId: checkout?.providerReferenceId ?? null,
                    preferenceId: checkout?.providerOrderId ?? null,
                    checkoutUrl,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                    appliedAt: null,
                    appliedResourceId: null,
                    metadata: { kind: 'meta_ads', campaignId: campaign.id, targetLabel: campaign.targetLabel, budgetClp: Number(campaign.budgetClp), feeClp: Number(campaign.feeClp), provider: 'mercadopago' },
                });
                return c.json({ ok: true, orderId: order.id, checkoutUrl: order.checkoutUrl, order: deps.paymentOrderToResponse(order) });
            }

            if (checkoutData.kind === 'serenata_booking') {
                if (!deps.serenataPayments) {
                    return c.json({ ok: false, error: 'Pagos de serenatas no disponibles.' }, 503);
                }
                const target = await deps.serenataPayments.getTarget(user.id, checkoutData.serenata.serenataId);
                if (!target) return c.json({ ok: false, error: 'Serenata no encontrada.' }, 404);
                if (target.status !== 'payment_pending') {
                    return c.json({ ok: false, error: 'Esta serenata no está pendiente de pago.' }, 409);
                }
                if (target.paymentStatus === 'paid') {
                    return c.json({ ok: false, error: 'Esta serenata ya fue pagada.' }, 409);
                }
                if (target.price == null || Number(target.price) <= 0) {
                    return c.json({ ok: false, error: 'Esta serenata no tiene un precio válido.' }, 409);
                }
                const vertical = 'serenatas';
                const returnUrl = deps.resolveMercadoPagoReturnUrl(vertical, checkoutData.returnUrl);
                const orderId = deps.makePaymentOrderId('serenata_booking');
                const backUrls = buildMercadoPagoCheckoutBackUrls(
                    deps.appendCheckoutParams,
                    returnUrl,
                    orderId,
                    'serenata_booking',
                );
                let checkout: Awaited<ReturnType<typeof createHostedCheckout>> | null = null;
                let checkoutUrl: string | null = null;
                try {
                    if (!mercadoPagoConfigured) {
                        throw new Error('Mercado Pago no está configurado en el backend.');
                    }
                    checkout = await createHostedCheckout({
                        orderId,
                        title: target.eventType ?? 'Serenata SimpleSerenatas',
                        description: `${target.recipientName} · ${new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric' }).format(target.eventDate)}`,
                        amount: Number(target.price),
                        currency: 'CLP',
                        user,
                        successUrl: backUrls.success,
                        failureUrl: backUrls.failure,
                        pendingUrl: backUrls.pending,
                        metadata: { kind: 'serenata_booking', vertical, serenataId: target.id },
                    });
                    checkoutUrl = checkout.checkoutUrl;
                } catch (error) {
                    if (process.env.NODE_ENV === 'production' || process.env.MERCADO_PAGO_DEV_CHECKOUT_FALLBACK === 'false') {
                        throw error;
                    }
                    const fallback = new URL(backUrls.success);
                    fallback.searchParams.set('payment_id', 'dev-approved');
                    checkoutUrl = fallback.toString();
                }

                await deps.serenataPayments.attachOrder(user.id, target.id, orderId);
                const order = deps.upsertPaymentOrder({
                    id: orderId,
                    userId: user.id,
                    vertical,
                    kind: 'serenata_booking',
                    title: target.eventType ?? 'Serenata SimpleSerenatas',
                    amount: Number(target.price ?? 0),
                    currency: 'CLP',
                    status: 'pending',
                    providerStatus: checkout?.providerStatus ?? 'dev_fallback',
                    providerReferenceId: checkout?.providerReferenceId ?? null,
                    preferenceId: checkout?.providerOrderId ?? null,
                    checkoutUrl,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                    appliedAt: null,
                    appliedResourceId: null,
                    metadata: { kind: 'serenata_booking', serenataId: target.id, recipientName: target.recipientName, provider: 'mercadopago' },
                });

                return c.json({ ok: true, orderId: order.id, checkoutUrl: order.checkoutUrl, order: deps.paymentOrderToResponse(order) });
            }

            if (checkoutData.kind === 'boost') {
                const vertical = checkoutData.vertical;
                if (vertical === 'agenda') {
                    return c.json({ ok: false, error: 'Los boosts de SimpleAgenda estarán disponibles más adelante.' }, 404);
                }
                const boostInput = checkoutData.boost;
                const returnUrl = deps.resolveMercadoPagoReturnUrl(vertical, checkoutData.returnUrl);
                const targetType = boostInput.targetType ?? deps.inferBoostTargetType?.(vertical) ?? 'listing';
                const target = deps.getBoostTargetById
                    ? await deps.getBoostTargetById(vertical, targetType, boostInput.listingId)
                    : deps.getBoostListingById(vertical, boostInput.listingId);
                if (!target) {
                    return c.json({ ok: false, error: 'Recurso no encontrado' }, 404);
                }
                let boostAccountId: string | null = null;
                if (vertical === 'autos' || vertical === 'propiedades') {
                    const membership = await getAccountMembership(user.id);
                    const activeAccountId = membership?.accountId ?? null;
                    const canManageAccount = canManageAccountRole(membership?.role);
                    const isPersonalAccount = Boolean(
                        activeAccountId && deps.isPersonalAccountForUser?.(user.id, activeAccountId),
                    );
                    const targetBelongsToAccount = target.accountId
                        ? target.accountId === activeAccountId
                        : Boolean(isPersonalAccount && target.ownerId === user.id);
                    if (!activeAccountId || !membership || !canManageAccount || !targetBelongsToAccount) {
                        return c.json({ ok: false, error: 'Solo quien administra este espacio puede contratar una promoción para sus publicaciones.' }, 403);
                    }
                    boostAccountId = target.accountId ?? activeAccountId;
                } else if (target.ownerId !== user.id) {
                    return c.json({ ok: false, error: 'No tienes permisos sobre este recurso' }, 403);
                }

                const section = boostInput.section
                    ? deps.parseBoostSection(boostInput.section, vertical)
                    : target.section;
                if (!deps.isBoostSectionAllowed(vertical, section)) {
                    return c.json({ ok: false, error: 'Sección inválida para esta vertical' }, 400);
                }

                const plan = deps.getBoostPlans(vertical, section).find((item: any) => item.id === boostInput.planId);
                if (!plan) {
                    return c.json({ ok: false, error: 'Plan no disponible' }, 400);
                }

                const includeLegacyPersonalBoosts = Boolean(
                    boostAccountId && deps.isPersonalAccountForUser?.(user.id, boostAccountId),
                );
                const existingBoostOrders = boostAccountId
                    ? deps.getBoostOrdersForAccount?.(
                        boostAccountId,
                        vertical,
                        includeLegacyPersonalBoosts ? user.id : undefined,
                    ) ?? []
                    : deps.getBoostOrdersForUser(user.id);
                const existingBoost = existingBoostOrders.some((order: any) => {
                    const orderTargetId = order.targetId ?? order.listingId;
                    if (order.vertical !== vertical || orderTargetId !== target.id) return false;
                    return order.status === 'active' || order.status === 'scheduled' || order.status === 'paused';
                });
                if (existingBoost) {
                    return c.json({ ok: false, error: 'Ya tienes un boost vigente para este recurso' }, 409);
                }

                if (deps.countReservedSlots(vertical, section) >= deps.MAX_BOOST_SLOTS_PER_SECTION) {
                    return c.json({ ok: false, error: 'No quedan cupos en esta sección para el periodo seleccionado' }, 409);
                }

                const orderId = deps.makePaymentOrderId('boost');
                const backUrls = buildMercadoPagoCheckoutBackUrls(deps.appendCheckoutParams, returnUrl, orderId, 'boost');
                const checkout = await createHostedCheckout({
                    orderId,
                    title: `Boost ${plan.name} · ${target.title}`,
                    description: `${deps.sectionLabel(section)} por ${plan.days} días`,
                    amount: plan.price,
                    currency: 'CLP',
                    user,
                    successUrl: backUrls.success,
                    failureUrl: backUrls.failure,
                    pendingUrl: backUrls.pending,
                    metadata: { kind: 'boost', vertical, targetType, targetId: target.id, listingId: target.id, section, planId: plan.id },
                });

                const order = deps.upsertPaymentOrder({
                    id: orderId,
                    accountId: boostAccountId,
                    userId: user.id,
                    vertical,
                    kind: 'boost',
                    title: `Boost ${plan.name} · ${target.title}`,
                    amount: plan.price,
                    currency: 'CLP',
                    status: 'pending',
                    providerStatus: checkout.providerStatus,
                    providerReferenceId: checkout.providerReferenceId,
                    preferenceId: checkout.providerOrderId,
                    checkoutUrl: checkout.checkoutUrl,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                    appliedAt: null,
                    appliedResourceId: null,
                    metadata: { kind: 'boost', targetType, targetId: target.id, listingId: target.id, section, planId: plan.id, listingTitle: target.title, provider: 'mercadopago' },
                });

                return c.json({ ok: true, orderId: order.id, checkoutUrl: order.checkoutUrl, order: deps.paymentOrderToResponse(order) });
            }

            if (checkoutData.kind === 'advertising') {
                const vertical = checkoutData.vertical;
                const advertisingInput = checkoutData.advertising;
                const membership = await getAccountMembership(user.id);
                const accountId = membership?.accountId ?? null;
                if (!accountId || !canManageAccountRole(membership?.role)) {
                    return c.json({ ok: false, error: 'Solo quien administra este espacio puede contratar campañas.' }, 403);
                }
                const includeLegacyPersonal = Boolean(deps.isPersonalAccountForUser?.(user.id, accountId));
                const campaign = await deps.getAdCampaignRecordForUser(
                    user.id,
                    advertisingInput.campaignId,
                    accountId,
                    includeLegacyPersonal,
                );
                if (!campaign || campaign.vertical !== vertical) {
                    return c.json({ ok: false, error: 'La campaña no existe o no pertenece a tu cuenta.' }, 404);
                }
                if (campaign.paymentStatus === 'paid') {
                    return c.json({ ok: false, error: 'Esa campaña ya fue pagada.' }, 409);
                }
                const returnUrl = deps.resolveMercadoPagoReturnUrl(vertical, checkoutData.returnUrl);
                const amount = deps.getAdvertisingPrice(vertical, campaign.format, campaign.durationDays);
                const orderId = deps.makePaymentOrderId('advertising');
                const backUrls = buildMercadoPagoCheckoutBackUrls(deps.appendCheckoutParams, returnUrl, orderId, 'advertising');
                const checkout = await createHostedCheckout({
                    orderId,
                    title: `Publicidad ${deps.AD_FORMAT_LABELS[campaign.format]} · ${campaign.name}`,
                    description: `${campaign.durationDays} días`,
                    amount,
                    currency: 'CLP',
                    user,
                    successUrl: backUrls.success,
                    failureUrl: backUrls.failure,
                    pendingUrl: backUrls.pending,
                    metadata: { kind: 'advertising', vertical, campaignId: campaign.id, format: campaign.format, durationDays: campaign.durationDays },
                });

                await deps.db.update(deps.tables.adCampaigns).set({
                    paymentStatus: 'pending',
                    updatedAt: new Date(),
                }).where(deps.dbHelpers.and(
                    deps.dbHelpers.eq(deps.tables.adCampaigns.id, campaign.id),
                    campaign.accountId
                        ? deps.dbHelpers.eq(deps.tables.adCampaigns.accountId, campaign.accountId)
                        : deps.dbHelpers.and(
                            deps.dbHelpers.eq(deps.tables.adCampaigns.userId, user.id),
                            deps.dbHelpers.isNull(deps.tables.adCampaigns.accountId),
                        ),
                ));

                const order = deps.upsertPaymentOrder({
                    id: orderId,
                    accountId,
                    userId: user.id,
                    vertical,
                    kind: 'advertising',
                    title: `Publicidad ${deps.AD_FORMAT_LABELS[campaign.format]} · ${campaign.name}`,
                    amount,
                    currency: 'CLP',
                    status: 'pending',
                    providerStatus: checkout.providerStatus,
                    providerReferenceId: checkout.providerReferenceId,
                    preferenceId: checkout.providerOrderId,
                    checkoutUrl: checkout.checkoutUrl,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                    appliedAt: null,
                    appliedResourceId: null,
                    metadata: { kind: 'advertising', campaignId: campaign.id, format: campaign.format, durationDays: campaign.durationDays, campaignName: campaign.name, provider: 'mercadopago' },
                });

                return c.json({ ok: true, orderId: order.id, checkoutUrl: order.checkoutUrl, order: deps.paymentOrderToResponse(order) });
            }

            const vertical = checkoutData.vertical;
            const resolvedPlanId = checkoutData.planId ?? checkoutData.subscription?.planId;
            const billingCycle = checkoutData.subscription?.billingCycle ?? 'monthly';
            if (!resolvedPlanId) {
                return c.json({ ok: false, error: 'planId es requerido' }, 400);
            }
            const returnUrl = deps.ensureMercadoPagoSubscriptionReturnUrl(vertical, checkoutData.returnUrl);
            const plan = deps.getPaidSubscriptionPlan(vertical, resolvedPlanId);
            if (!plan) {
                return c.json({ ok: false, error: 'Plan no disponible' }, 400);
            }
            if (
                marketplaceBillingContext
                && !isMarketplacePlanAvailableForAccount(marketplaceBillingContext.accountKind, plan.id)
            ) {
                return c.json({
                    ok: false,
                    error: marketplaceBillingContext.accountKind === 'individual'
                        ? 'Este espacio está configurado para uso particular y conserva el plan gratuito. Cambia la actividad a profesional o empresa desde Mi negocio para contratar un plan de trabajo.'
                        : 'El plan Empresa está disponible para espacios configurados como inmobiliaria o empresa.',
                }, 403);
            }
            if (billingCycle === 'annual' && (vertical !== 'agenda' || !['pro', 'pro_plus', 'enterprise'].includes(plan.id))) {
                return c.json({ ok: false, error: 'La facturación anual solo está disponible para los planes pagados de SimpleAgenda.' }, 400);
            }
            // SimpleAgenda Negocios se contrata en la app solo mensual (el cobro sube o baja según los profesionales).
            const isAgendaBusinessCheckout = vertical === 'agenda' && plan.id === 'enterprise';
            if (isAgendaBusinessCheckout && billingCycle !== 'monthly') {
                return c.json({ ok: false, error: 'El plan Negocios anual se contrata escribiéndonos por WhatsApp.' }, 400);
            }
            let agendaUpgrade: AgendaProToBusinessUpgrade | null = null;
            let subscriptionAlreadyActive = false;
            try {
                const dbSub = await loadCurrentSubscriptionFromDb(
                    user.id,
                    vertical,
                    subscriptionAccountId,
                    vertical === 'serenatas' ? { billingProfileType: subscriptionBillingProfileType } : undefined,
                );
                if (dbSub?.status === 'active') {
                    const currentBillingCycle = dbSub.billingCycle ?? 'monthly';
                    if (dbSub.planSlug === plan.id && currentBillingCycle === billingCycle) {
                        subscriptionAlreadyActive = true;
                    } else if (isAgendaBusinessCheckout && (dbSub.planSlug === 'pro' || dbSub.planSlug === 'pro_plus')) {
                        // Pro → Negocios: sin cancelar antes; Pro se corta al confirmar y lo pagado no se pierde.
                        agendaUpgrade = await planAgendaProToBusinessUpgrade(dbSub);
                    } else if (vertical === 'agenda' && dbSub.providerStatus === 'renewal_cancelled' && dbSub.expiresAt) {
                        // Ya canceló: mantiene lo pagado hasta su fecha y después puede elegir otro plan.
                        const until = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(dbSub.expiresAt);
                        return c.json({
                            ok: false,
                            error: `Tu plan ${dbSub.planName} ya no se renueva y sigue activo hasta el ${until}. Desde esa fecha podrás contratar ${plan.name}.`,
                        }, 409);
                    } else {
                        return c.json({
                            ok: false,
                            error: `Cancela tu suscripción ${dbSub.planName} ${currentBillingCycle === 'annual' ? 'anual' : 'mensual'} antes de contratar ${plan.name} ${billingCycle === 'annual' ? 'anual' : 'mensual'} para evitar cobros duplicados.`,
                        }, 409);
                    }
                } else {
                    const memorySub = deps.getCurrentSubscription(
                        user.id,
                        vertical,
                        subscriptionAccountId,
                        subscriptionBillingProfileType,
                    );
                    if (memorySub?.status === 'active') {
                        const currentBillingCycle = memorySub.billingCycle ?? 'monthly';
                        if (memorySub.planId === plan.id && currentBillingCycle === billingCycle) {
                            subscriptionAlreadyActive = true;
                        } else if (isAgendaBusinessCheckout && (memorySub.planId === 'pro' || memorySub.planId === 'pro_plus')) {
                            agendaUpgrade = { firstChargeAt: null, replacesProviderSubscriptionId: null };
                        } else {
                            return c.json({
                                ok: false,
                                error: `Cancela tu suscripción ${memorySub.planName} ${currentBillingCycle === 'annual' ? 'anual' : 'mensual'} antes de contratar ${plan.name} ${billingCycle === 'annual' ? 'anual' : 'mensual'} para evitar cobros duplicados.`,
                            }, 409);
                        }
                    } else if (vertical === 'agenda') {
                        const profile = agendaBillingContext?.accountId
                            ? await deps.dbQuery.agendaProfessionalProfiles.findFirst({
                                where: deps.dbHelpers.and(
                                    deps.dbHelpers.eq(deps.tables2.agendaProfessionalProfiles.userId, user.id),
                                    deps.dbHelpers.eq(deps.tables2.agendaProfessionalProfiles.accountId, agendaBillingContext.accountId),
                                ),
                            })
                            : null;
                        const profilePlan = profile?.plan;
                        const profilePlanExpiresAt = profile?.planExpiresAt;
                        const profileHasPaidPlan =
                            Boolean(profile)
                            &&
                            (profilePlan === 'pro' || profilePlan === 'pro_plus')
                            && (!profilePlanExpiresAt || profilePlanExpiresAt >= new Date());

                        if (profileHasPaidPlan && isAgendaBusinessCheckout) {
                            // Pro de regalo (sin cobro): Negocios se cobra al contratar.
                            agendaUpgrade = { firstChargeAt: null, replacesProviderSubscriptionId: null };
                        } else if (profileHasPaidPlan) {
                            const profilePlanName = profilePlan === 'pro_plus' ? 'Pro+' : 'Pro';
                            if (profilePlan !== plan.id || billingCycle !== 'monthly') {
                                return c.json({
                                    ok: false,
                                    error: `Cancela tu suscripción ${profilePlanName} mensual antes de contratar ${plan.name} ${billingCycle === 'annual' ? 'anual' : 'mensual'} para evitar cobros duplicados.`,
                                }, 409);
                            }
                            subscriptionAlreadyActive = true;
                        }
                    }
                }
            } catch (dbErr) {
                logger.error('[payments/checkout] subscription DB lookup failed:', dbErr);
                return c.json({
                    ok: false,
                    error: 'No pudimos verificar tu suscripción actual. Inténtalo nuevamente antes de iniciar otro cobro.',
                }, 503);
            }
            if (subscriptionAlreadyActive) {
                return c.json({
                    ok: true,
                    alreadyActive: true,
                    checkoutUrl: returnUrl,
                    message: 'Ese plan ya está activo en tu cuenta.',
                });
            }

            const paymentProvider = resolvePaymentProvider(user.residenceCountryCode);
            if (!mercadoPagoConfigured) {
                if (process.env.NODE_ENV === 'production' || !mercadoPagoDevCheckoutFallbackEnabled()) {
                    return c.json({ ok: false, error: 'Mercado Pago no está configurado en el backend.' }, 503);
                }
            }

            const orderId = deps.makePaymentOrderId('subscription');
            const billing = getSubscriptionBillingCharge(paymentProvider, vertical, plan, billingCycle);
            const subscriptionChargeAmount = isAgendaBusinessCheckout && billing.currency === 'CLP' && subscriptionAccountId
                ? agendaBusinessMonthlyChargeClp(Math.max(1, await countAgendaSeats(subscriptionAccountId)))
                : billing.amount;
            const firstChargeAt = agendaUpgrade?.firstChargeAt ?? null;
            const subscriptionCurrency = billing.currency;
            const subscriptionBackUrl = deps.appendCheckoutParams(returnUrl, {
                checkout: 'return',
                purchaseId: orderId,
                kind: 'subscription',
            });
            const subscriptionReason = `Suscripción ${plan.name} ${billingCycle === 'annual' ? 'anual' : 'mensual'} · ${vertical === 'autos' ? 'SimpleAutos' : vertical === 'propiedades' ? 'SimplePropiedades' : vertical === 'serenatas' ? 'SimpleSerenatas' : 'SimpleAgenda'}`;

            let providerReferenceId: string;
            let checkoutUrl: string | null;
            let providerStatus: string;
            let orderStatus: 'authorized' | 'pending';

            if (!mercadoPagoConfigured) {
                providerReferenceId = `dev-preapproval-${orderId}`;
                checkoutUrl = subscriptionBackUrl;
                providerStatus = 'dev_fallback';
                orderStatus = 'authorized';
            } else {
                try {
                    const preapproval = await deps.createPreapproval({
                        externalReference: orderId,
                        reason: subscriptionReason,
                        amount: subscriptionChargeAmount,
                        currencyId: subscriptionCurrency,
                        payerEmail: user.email,
                        backUrl: subscriptionBackUrl,
                        billingCycle,
                        startDate: firstChargeAt,
                    });
                    providerReferenceId = preapproval.id;
                    checkoutUrl = preapproval.initPoint;
                    providerStatus = preapproval.status ?? 'pending';
                    orderStatus = preapproval.status === 'authorized' ? 'authorized' : 'pending';
                    if (!checkoutUrl && mercadoPagoDevCheckoutFallbackEnabled()) {
                        providerReferenceId = `dev-preapproval-${orderId}`;
                        checkoutUrl = subscriptionBackUrl;
                        providerStatus = 'dev_fallback';
                        orderStatus = 'authorized';
                    }
                } catch (error) {
                    if (process.env.NODE_ENV === 'production' || !mercadoPagoDevCheckoutFallbackEnabled()) {
                        throw error;
                    }
                    providerReferenceId = `dev-preapproval-${orderId}`;
                    checkoutUrl = subscriptionBackUrl;
                    providerStatus = 'dev_fallback';
                    orderStatus = 'authorized';
                }
            }

            const order = deps.upsertPaymentOrder({
                id: orderId,
                accountId: marketplaceBillingContext?.accountId ?? subscriptionAccountId,
                userId: user.id,
                vertical,
                kind: 'subscription',
                title: `Suscripción ${plan.name} ${billingCycle === 'annual' ? 'anual' : 'mensual'}`,
                amount: subscriptionChargeAmount,
                currency: subscriptionCurrency,
                status: orderStatus,
                providerStatus,
                providerReferenceId,
                preferenceId: null,
                checkoutUrl,
                createdAt: Date.now(),
                updatedAt: Date.now(),
                appliedAt: null,
                appliedResourceId: null,
                metadata: {
                    kind: 'subscription',
                    planId: plan.id,
                    planName: plan.name,
                    billingCycle,
                    ...(subscriptionBillingProfileType ? { billingProfileType: subscriptionBillingProfileType } : {}),
                    chargeAmountClp: subscriptionCurrency === 'CLP' ? subscriptionChargeAmount : undefined,
                    ...(agendaUpgrade ? {
                        upgradeFromPro: true,
                        replacesProviderSubscriptionId: agendaUpgrade.replacesProviderSubscriptionId ?? undefined,
                        firstChargeAt: firstChargeAt ? firstChargeAt.toISOString() : undefined,
                    } : {}),
                    vatIncluded: subscriptionCurrency === 'CLP',
                    vatRateBps: subscriptionCurrency === 'CLP' ? CHILE_VAT_RATE_BPS : undefined,
                    promotion: vertical === 'agenda' && plan.promotion ? {
                        promoPriceMonthly: plan.promotion.priceMonthly,
                        regularPriceMonthly: plan.priceMonthly,
                        durationMonths: plan.promotion.durationMonths,
                        currency: 'CLP',
                        taxInclusive: false,
                    } : undefined,
                    provider: paymentProvider,
                },
            });

            try {
                await persistPaymentOrderToDb({
                    id: String(order.id),
                    accountId: order.accountId ?? null,
                    userId: user.id,
                    vertical,
                    kind: 'subscription',
                    title: String(order.title),
                    amount: subscriptionChargeAmount,
                    currency: subscriptionCurrency,
                    status: orderStatus,
                    providerStatus,
                    providerReferenceId,
                    preferenceId: null,
                    checkoutUrl,
                    createdAt: Number(order.createdAt),
                    updatedAt: Number(order.updatedAt),
                    appliedAt: null,
                    appliedResourceId: null,
                    metadata: order.metadata as Record<string, unknown>,
                });
            } catch (dbErr) {
                logger.error('[payments/checkout] subscription order persist failed:', dbErr);
                let providerCheckoutCancelled = isDevMercadoPagoPreapprovalId(providerReferenceId);
                if (providerReferenceId && !providerCheckoutCancelled) {
                    try {
                        await cancelPreapproval(providerReferenceId);
                        providerCheckoutCancelled = true;
                    } catch (cancelErr) {
                        logger.error('[payments/checkout] failed to cancel unpersisted subscription:', cancelErr);
                    }
                }

                try {
                    await deps.updatePaymentOrder(user.id, String(order.id), (current: Record<string, unknown>) => ({
                        ...current,
                        ...(providerCheckoutCancelled
                            ? { status: 'cancelled', providerStatus: 'cancelled_after_order_persist_failure' }
                            : { providerStatus: 'order_persist_failed_cancellation_unconfirmed' }),
                        checkoutUrl: null,
                        updatedAt: Date.now(),
                    }));
                } catch (updateErr) {
                    logger.error('[payments/checkout] failed to mark unavailable subscription order:', updateErr);
                }

                return c.json({
                    ok: false,
                    error: providerCheckoutCancelled
                        ? 'No pudimos guardar la orden y cancelamos el checkout. Intenta nuevamente en unos minutos.'
                        : 'No pudimos guardar la orden ni confirmar la cancelación del checkout. No vuelvas a iniciar el pago; contacta a soporte para revisar el estado.',
                }, 503);
            }

            return c.json({ ok: true, orderId: order.id, checkoutUrl: order.checkoutUrl, order: deps.paymentOrderToResponse(order) });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'No pudimos iniciar el checkout.';
            const status = message.includes('requiere una URL publica HTTPS') ? 400 : 502;
            return c.json({ ok: false, error: message }, status);
        }
    });

    app.post('/payments/confirm', deps.requireVerifiedSession, async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const payload = await c.req.json().catch(() => null);
        const parsed = deps.schemas.confirmCheckoutSchema.safeParse(payload);
        if (!parsed.success) return c.json({ ok: false, error: 'Payload inválido' }, 400);

        const paymentId = parsed.data.paymentId != null ? String(parsed.data.paymentId) : '';
        let order = deps.getPaymentOrdersForUser(user.id).find((item: any) => item.id === parsed.data.orderId);
        if (!order && deps.loadPaymentOrderFromDb) {
            const loaded = await deps.loadPaymentOrderFromDb(parsed.data.orderId);
            if (loaded && loaded.userId === user.id) {
                order = deps.upsertPaymentOrder(loaded);
            }
        }
        if (!order) {
            return c.json({ ok: false, error: 'Orden no encontrada' }, 404);
        }

        try {
            if (order.kind === 'subscription') {
                const providerReferenceId = String(order.providerReferenceId ?? '');
                const isDevPreapproval = isDevMercadoPagoPreapprovalId(providerReferenceId);

                if (!deps.isMercadoPagoConfigured() && !isDevPreapproval) {
                    return c.json({ ok: false, error: 'Mercado Pago no está configurado en el backend.' }, 503);
                }
                if (!providerReferenceId) {
                    return c.json({ ok: false, error: 'La suscripción no tiene referencia del proveedor de pago.' }, 409);
                }

                let providerStatus: string;

                if (isDevPreapproval) {
                    providerStatus = 'authorized';
                } else {
                    const providerPayload = await deps.getPreapprovalById(providerReferenceId);
                    providerStatus = String((providerPayload as any)?.status ?? '');
                    const externalReference = String((providerPayload as any)?.external_reference ?? '');
                    if (externalReference && externalReference !== order.id) {
                        return c.json({ ok: false, error: 'La respuesta de Mercado Pago no coincide con esta orden.' }, 409);
                    }
                }

                const confirmed = await confirmSubscriptionFromPreapproval(
                    subscriptionConfirmDeps(),
                    {
                        userId: user.id,
                        order,
                        providerStatus,
                        providerPreapprovalId: providerReferenceId,
                    },
                );

                if (!confirmed.ok) {
                    const httpStatus =
                        confirmed.status === 400 ? 400
                        : confirmed.status === 404 ? 404
                        : 409;
                    return c.json({ ok: false, error: confirmed.error }, httpStatus);
                }

                const memorySub = confirmed.applied
                    ? (confirmed.subscription as Record<string, unknown>)
                    : (typeof order.accountId === 'string'
                        ? deps.getCurrentSubscription(user.id, order.vertical, order.accountId)
                        : deps.getCurrentSubscription(user.id, order.vertical, null));
                return c.json({
                    ok: true,
                    status: confirmed.order.status,
                    order: deps.paymentOrderToResponse(confirmed.order),
                    subscription: deps.activeSubscriptionToResponse(memorySub),
                });
            }

            if (!deps.isMercadoPagoConfigured()) {
                return c.json({ ok: false, error: 'Mercado Pago no está configurado en el backend.' }, 503);
            }

            const paymentReferenceId = paymentId || order.providerReferenceId || '';
            const confirmed = await confirmPaymentFromProvider(deps, {
                userId: user.id,
                orderId: order.id,
                paymentReferenceId,
            });
            if (!confirmed.ok) {
                const status = (confirmed.status === 400 || confirmed.status === 404 || confirmed.status === 409)
                    ? confirmed.status
                    : 409;
                return c.json({ ok: false, error: confirmed.error }, status);
            }
            return c.json({ ok: true, status: confirmed.status, order: confirmed.order, ...confirmed.extra });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'No pudimos validar el pago.';
            return c.json({ ok: false, error: message }, 502);
        }
    });

    app.post('/payments/mercadopago/webhook', async (c) => {
        try {
            const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
            const bodyData = (body.data ?? {}) as Record<string, unknown>;
            const topic = String(c.req.query('topic') ?? c.req.query('type') ?? body.type ?? '');
            const paymentId = String(c.req.query('id') ?? c.req.query('data.id') ?? bodyData.id ?? body.id ?? '');

            const signatureResult = verifyMercadoPagoWebhookSignature({
                xSignature: c.req.header('x-signature'),
                xRequestId: c.req.header('x-request-id'),
                dataId: paymentId || null,
            });
            if (signatureResult === false) {
                return c.json({ ok: false, error: 'Firma de webhook inválida o no permitida' }, 401);
            }

            const isPreapproval =
                topic === 'preapproval'
                || topic === 'subscription_preapproval'
                || String(body.type ?? '').includes('preapproval');
            if (isPreapproval) {
                const preapprovalId = String(
                    c.req.query('id') ?? c.req.query('data.id') ?? bodyData.id ?? body.id ?? '',
                );
                if (!preapprovalId) return c.json({ ok: true });

                const processedPre = deps.processedMercadoPagoWebhookPreapprovalIds;
                if (processedPre?.has(preapprovalId)) {
                    return c.json({ ok: true, duplicate: true });
                }

                let providerPayload: Record<string, unknown>;
                try {
                    providerPayload = (await getPreapprovalById(preapprovalId)) as Record<string, unknown>;
                } catch (err) {
                    logger.warn('[payments] MP webhook preapproval: no se pudo consultar:', { error: err instanceof Error ? err.message : String(err) });
                    return c.json({ ok: true });
                }

                const providerStatus = String(providerPayload.status ?? '');
                const orderId = String(providerPayload.external_reference ?? '');
                if (!orderId) return c.json({ ok: true });

                let located = findPaymentOrderByExternalReference(deps.paymentOrdersByUser, orderId);
                if (!located && deps.loadPaymentOrderFromDb) {
                    const hydrated = await deps.loadPaymentOrderFromDb(orderId);
                    if (hydrated) {
                        deps.upsertPaymentOrder(hydrated);
                        located = {
                            userId: String(hydrated.userId),
                            order: { id: String(hydrated.id), userId: String(hydrated.userId) },
                        };
                    }
                }
                if (!located) return c.json({ ok: true });

                const fullOrder = deps.getPaymentOrdersForUser(located.userId).find((o: { id: string }) => o.id === orderId)
                    ?? (await deps.loadPaymentOrderFromDb?.(orderId));
                if (!fullOrder || fullOrder.kind !== 'subscription') return c.json({ ok: true });

                const result = await confirmSubscriptionFromPreapproval(
                    {
                        getPaidSubscriptionPlan: deps.getPaidSubscriptionPlan,
                        upsertActiveSubscription: deps.upsertActiveSubscription,
                        makeSubscriptionId: deps.makeSubscriptionId,
                        updatePaymentOrder: deps.updatePaymentOrder,
                        getCurrentSubscription: deps.getCurrentSubscription,
                        getPrimaryAccountIdForUser: deps.getPrimaryAccountIdForUser,
                        getPersonalAccountIdForUser: deps.getPersonalAccountIdForUser,
                        parseMercadoPagoPreapprovalStatus: deps.parseMercadoPagoPreapprovalStatus,
                        cancelActiveSubscriptionForUser: deps.cancelActiveSubscriptionForUser,
                    },
                    {
                        userId: located.userId,
                        order: fullOrder as Record<string, unknown>,
                        providerStatus,
                        providerPreapprovalId: preapprovalId,
                    },
                );

                if (result.ok) {
                    if (result.applied) {
                        processedPre?.add(preapprovalId);
                    }
                } else {
                    logger.warn('[payments] MP webhook preapproval: confirmación fallida:', { error: result.error });
                }

                return c.json({ ok: true });
            }

            const isPayment = topic === 'payment' || String(body.type ?? '') === 'payment';
            if (!isPayment) return c.json({ ok: true });
            if (!paymentId) return c.json({ ok: true });

            const processed = deps.processedMercadoPagoWebhookPaymentIds;
            if (processed?.has(paymentId)) {
                return c.json({ ok: true, duplicate: true });
            }

            let providerPayload: Record<string, unknown>;
            try {
                providerPayload = (await getPaymentById(paymentId)) as Record<string, unknown>;
            } catch (err) {
                logger.warn('[payments] MP webhook: no se pudo consultar el pago:', { error: err instanceof Error ? err.message : String(err) });
                if (signatureResult !== 'unsigned') {
                    return c.json({ ok: true });
                }
                providerPayload = {
                    status: String(body.status ?? bodyData.status ?? ''),
                    external_reference: String(body.external_reference ?? bodyData.external_reference ?? ''),
                };
            }

            const providerStatus = String(providerPayload.status ?? '');
            if (providerStatus !== 'approved') {
                return c.json({ ok: true });
            }

            const orderId = String(providerPayload.external_reference ?? '');
            if (!orderId) return c.json({ ok: true });

            let located = findPaymentOrderByExternalReference(deps.paymentOrdersByUser, orderId);
            if (!located && deps.loadPaymentOrderFromDb) {
                const hydrated = await deps.loadPaymentOrderFromDb(orderId);
                if (hydrated) {
                    deps.upsertPaymentOrder(hydrated);
                    located = {
                        userId: String(hydrated.userId),
                        order: { id: String(hydrated.id), userId: String(hydrated.userId) },
                    };
                }
            } else if (!located && deps.findPaymentOrderByIdFromDb) {
                located = await deps.findPaymentOrderByIdFromDb(orderId);
                if (located && deps.loadPaymentOrderFromDb) {
                    const hydrated = await deps.loadPaymentOrderFromDb(orderId);
                    if (hydrated) deps.upsertPaymentOrder(hydrated);
                }
            }
            if (!located) return c.json({ ok: true });

            const result = await confirmPaymentFromProvider(deps, {
                userId: located.userId,
                orderId: located.order.id,
                paymentReferenceId: paymentId,
                providerPayload,
            });

            if (result.ok) {
                processed?.add(paymentId);
            } else {
                logger.warn('[payments] MP webhook: confirmación fallida:', { error: result.error });
            }

            return c.json({ ok: true });
        } catch (error) {
            logger.error('[payments] MP webhook error:', error);
            return c.json({ ok: true });
        }
    });

    return app;
}

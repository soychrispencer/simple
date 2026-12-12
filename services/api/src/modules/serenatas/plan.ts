import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { serenataOwners } from '../../db/schema.js';
import { loadCurrentSubscriptionFromDb } from '../subscriptions/persist-db.js';
import type { SerenataBillingProfileType } from '../../lib/domain-types.js';
import {
    APP_COMMISSION_FREE_BPS,
    APP_COMMISSION_PRO_BPS,
    COMMISSION_VAT_BPS,
    SERENATA_PRO_PRICE_MONTHLY_CLP,
    SERENATA_TRIAL_DAYS,
    SERENATA_FREE_MONTHLY_SERENATAS,
    serenataPlanMonthlyChargeClp,
    serenataProMonthlyChargeClp,
    appCommissionBpsForPlan,
    commissionPercentFromBps,
    exampleAppCommissionClp,
    planLabel,
    type SerenataBillingPlanId,
} from './plan-config.js';
import { isPlatformLaunchActive } from '@simple/utils';

export async function resolveActiveSerenataBillingPlan(
    userId: string,
    billingProfileType: SerenataBillingProfileType = 'provider',
): Promise<SerenataBillingPlanId> {
    const dbSub = await loadCurrentSubscriptionFromDb(userId, 'serenatas', undefined, { billingProfileType });
    if (dbSub && (dbSub.planSlug === 'pro' || dbSub.planSlug === 'enterprise') && dbSub.status === 'active') {
        return 'pro';
    }

    if (billingProfileType === 'provider') {
        const owner = await db.query.serenataOwners.findFirst({
            where: eq(serenataOwners.userId, userId),
            columns: { subscriptionStatus: true },
        });
        if (owner?.subscriptionStatus === 'active') return 'pro';
    }

    return 'free';
}

export type SerenataMePlanResponse = {
    billingProfileType: SerenataBillingProfileType;
    plan: SerenataBillingPlanId;
    planLabel: string;
    /** @deprecated Legacy: el modelo actual es Gratis permanente + Pro (prueba Pro opcional de 14 días). */
    alwaysFreeMonthly: true;
    /** @deprecated SimpleSerenatas no cobra comisión por serenata. */
    ownerOwnSerenataCommissionPercent: 0;
    /** @deprecated SimpleSerenatas no cobra comisión por serenata. */
    commissionAppBps: number;
    /** @deprecated SimpleSerenatas no cobra comisión por serenata. */
    commissionAppPercent: number;
    /** @deprecated Solo aplica a cálculos legacy de comisión, no al modelo comercial actual. */
    commissionVatBps: number;
    /** @deprecated Solo aplica a cálculos legacy de comisión, no al modelo comercial actual. */
    commissionVatPercent: number;
    proPriceMonthly: number;
    /** Neto mensual antes de IVA (referencia en UI). */
    proPriceMonthlyNet: number;
    /** Total mensual cobrado en checkout MP (neto + IVA). */
    proPriceMonthlyWithVat: number;
    proCheckoutAvailable: boolean;
    trialDays: number;
    trialEndsAt: string | null;
    trialActive: boolean;
    /** Puede activar la prueba Pro opcional (nunca la usó y no tiene Pro). */
    trialAvailable: boolean;
    /** Tope mensual de serenatas nuevas registradas por el dueño en Gratis. */
    freeMonthlySerenatas: number;
    /** Siempre false: Gratis es permanente y el panel no se bloquea. Se mantiene por compatibilidad. */
    subscriptionRequired: boolean;
    profileVisibilityStatus: 'trial' | 'active' | 'paused';
    exampleGrossClp: number;
    example: ReturnType<typeof exampleAppCommissionClp>;
    constants: {
        APP_COMMISSION_FREE_BPS: number;
        APP_COMMISSION_PRO_BPS: number;
        COMMISSION_VAT_BPS: number;
    };
};

export function buildSerenataMePlanResponse(
    plan: SerenataBillingPlanId,
    options: {
        billingProfileType?: SerenataBillingProfileType;
        proCheckoutAvailable: boolean;
        exampleGrossClp?: number;
        trialEndsAt?: Date | string | null;
    },
): SerenataMePlanResponse {
    const commissionAppBps = appCommissionBpsForPlan(plan);
    const exampleGrossClp = options.exampleGrossClp ?? 100_000;
    const trialEndsAt = options.trialEndsAt
        ? new Date(options.trialEndsAt)
        : null;
    const isPaidPlan = plan === 'pro';
    const validTrialEnd = trialEndsAt && !Number.isNaN(trialEndsAt.getTime()) ? trialEndsAt : null;
    // Gratis es permanente: terminar la prueba no bloquea el panel ni pausa el perfil.
    let subscriptionRequired = false;
    let trialActive = !isPaidPlan && Boolean(validTrialEnd && validTrialEnd.getTime() >= Date.now());
    const trialAvailable = !isPaidPlan && !validTrialEnd;
    let profileVisibilityStatus: SerenataMePlanResponse['profileVisibilityStatus'] = trialActive ? 'trial' : 'active';
    let proCheckoutAvailable = options.proCheckoutAvailable;
    let resolvedPlanLabel = planLabel(plan);

    if (isPlatformLaunchActive('serenatas')) {
        subscriptionRequired = false;
        trialActive = true;
        profileVisibilityStatus = 'active';
        proCheckoutAvailable = false;
        resolvedPlanLabel = 'Lanzamiento';
    }

    return {
        billingProfileType: options.billingProfileType ?? 'provider',
        plan,
        planLabel: resolvedPlanLabel,
        alwaysFreeMonthly: true,
        ownerOwnSerenataCommissionPercent: 0,
        commissionAppBps,
        commissionAppPercent: commissionPercentFromBps(commissionAppBps),
        commissionVatBps: COMMISSION_VAT_BPS,
        commissionVatPercent: commissionPercentFromBps(COMMISSION_VAT_BPS),
        proPriceMonthly: SERENATA_PRO_PRICE_MONTHLY_CLP,
        proPriceMonthlyNet: SERENATA_PRO_PRICE_MONTHLY_CLP,
        proPriceMonthlyWithVat: serenataProMonthlyChargeClp(),
        proCheckoutAvailable,
        trialDays: SERENATA_TRIAL_DAYS,
        trialEndsAt: trialEndsAt && !Number.isNaN(trialEndsAt.getTime()) ? trialEndsAt.toISOString() : null,
        trialActive,
        trialAvailable: trialAvailable && !isPlatformLaunchActive('serenatas'),
        freeMonthlySerenatas: SERENATA_FREE_MONTHLY_SERENATAS,
        subscriptionRequired,
        profileVisibilityStatus,
        exampleGrossClp,
        example: exampleAppCommissionClp(exampleGrossClp, plan),
        constants: {
            APP_COMMISSION_FREE_BPS,
            APP_COMMISSION_PRO_BPS,
            COMMISSION_VAT_BPS,
        },
    };
}

export type FansSaasPlanId = 'starter' | 'creator' | 'studio';
export type FansAgencyRole = 'owner' | 'manager' | 'chatter' | 'editor' | 'accounting';
export type FansCreatorKind = 'human_verified' | 'ai_virtual' | 'ai_authorized_twin';
export type FansContentLane = 'sfw' | 'adult_verified';
export type FansCurrencyCode = 'CLP' | 'USD' | 'MXN' | 'COP' | 'ARS' | 'BRL' | 'PEN';

export type FansCreatorBillingStatus =
    | 'pending_verification'
    | 'trialing'
    | 'active'
    | 'grace'
    | 'paused'
    | 'suspended';

export const FANS_TRIAL_DAYS = 14;
export const FANS_GRACE_DAYS = 5;

export const FANS_CURRENCY_META: Record<FansCurrencyCode, {
    code: FansCurrencyCode;
    symbol: string;
    locale: string;
    defaultSubPrice: number;
    defaultPpvPrice: number;
    minTip: number;
    usdRateApprox: number;
}> = {
    CLP: { code: 'CLP', symbol: '$', locale: 'es-CL', defaultSubPrice: 7990, defaultPpvPrice: 4990, minTip: 1000, usdRateApprox: 950 },
    USD: { code: 'USD', symbol: 'US$', locale: 'en-US', defaultSubPrice: 12, defaultPpvPrice: 7, minTip: 3, usdRateApprox: 1 },
    MXN: { code: 'MXN', symbol: 'MX$', locale: 'es-MX', defaultSubPrice: 189, defaultPpvPrice: 99, minTip: 40, usdRateApprox: 19 },
    COP: { code: 'COP', symbol: 'COP$', locale: 'es-CO', defaultSubPrice: 39900, defaultPpvPrice: 19900, minTip: 8000, usdRateApprox: 4200 },
    ARS: { code: 'ARS', symbol: 'AR$', locale: 'es-AR', defaultSubPrice: 9900, defaultPpvPrice: 4900, minTip: 2000, usdRateApprox: 1100 },
    BRL: { code: 'BRL', symbol: 'R$', locale: 'pt-BR', defaultSubPrice: 49, defaultPpvPrice: 25, minTip: 10, usdRateApprox: 5.5 },
    PEN: { code: 'PEN', symbol: 'S/', locale: 'es-PE', defaultSubPrice: 35, defaultPpvPrice: 19, minTip: 8, usdRateApprox: 3.7 },
};

export type FansSaasPlanDefinition = {
    id: FansSaasPlanId;
    name: string;
    priceMonthlyUsd: number;
    simpleCommissionPct: 0;
    storageQuotaBytes: number;
    maxFileSizeBytes: number;
    storageLabel: string;
    maxProfiles: number;
    maxAiProfiles: number;
    maxCollabsPerPost: number;
    maxAgencyMembers: number;
    trialDays: number;
    graceDays: number;
    customDomainAllowed: boolean;
    coStreamingAllowed: boolean;
    popular?: boolean;
    description: string;
    features: string[];
};

export const FANS_SAAS_PLANS: Record<FansSaasPlanId, FansSaasPlanDefinition> = {
    starter: {
        id: 'starter',
        name: 'Inicial',
        priceMonthlyUsd: 9,
        simpleCommissionPct: 0,
        storageQuotaBytes: 25 * 1024 * 1024 * 1024,
        maxFileSizeBytes: 100 * 1024 * 1024,
        storageLabel: '25 GB incluidos',
        maxProfiles: 1,
        maxAiProfiles: 0,
        maxCollabsPerPost: 2,
        maxAgencyMembers: 1,
        trialDays: FANS_TRIAL_DAYS,
        graceDays: FANS_GRACE_DAYS,
        customDomainAllowed: false,
        coStreamingAllowed: false,
        description: 'Para comenzar a monetizar directo a tus cuentas después de tus 14 días de prueba.',
        features: [
            '0% comisión siempre sobre suscripciones y ventas',
            '1 perfil de creador verificado y cobro directo (MP y USDC)',
            'Suscripciones, contenido pago, propinas y mensajería',
            '25 GB incluidos con optimización automática',
        ],
    },
    creator: {
        id: 'creator',
        name: 'Creador',
        priceMonthlyUsd: 19,
        simpleCommissionPct: 0,
        storageQuotaBytes: 100 * 1024 * 1024 * 1024,
        maxFileSizeBytes: 250 * 1024 * 1024,
        storageLabel: '100 GB incluidos',
        maxProfiles: 1,
        maxAiProfiles: 0,
        maxCollabsPerPost: 4,
        maxAgencyMembers: 1,
        trialDays: FANS_TRIAL_DAYS,
        graceDays: FANS_GRACE_DAYS,
        customDomainAllowed: true,
        coStreamingAllowed: true,
        popular: true,
        description: 'Para creadores individuales que quieren escalar ventas e ingresos sin comisiones.',
        features: [
            'Todo lo del plan Inicial + 100 GB incluidos',
            'CRM avanzado, notas por fan, respuestas rápidas y pases exclusivos gratis',
            'Co-streaming en vivo, colecciones y enlace propio',
            '1 perfil individual Pro + 4 colaboradores por publicación',
        ],
    },
    studio: {
        id: 'studio',
        name: 'Estudio / Agencia',
        priceMonthlyUsd: 79,
        simpleCommissionPct: 0,
        storageQuotaBytes: 500 * 1024 * 1024 * 1024,
        maxFileSizeBytes: 500 * 1024 * 1024,
        storageLabel: '500 GB compartidos',
        maxProfiles: 5,
        maxAiProfiles: 5,
        maxCollabsPerPost: 6,
        maxAgencyMembers: 15,
        trialDays: FANS_TRIAL_DAYS,
        graceDays: FANS_GRACE_DAYS,
        customDomainAllowed: true,
        coStreamingAllowed: true,
        description: 'Gestión centralizada para agencias, equipos y hasta 5 creadores.',
        features: [
            'Todo lo del plan Creador + 500 GB compartidos',
            'Hasta 5 perfiles de creadores bajo una sola cuenta',
            'Equipos de hasta 15 miembros con roles y permisos',
            'CRM centralizado, repartos automáticos y analítica consolidada',
        ],
    },
};

export type FansSaasPlanDbOverride = {
    id: string;
    name?: string | null;
    priceMonthlyUsd?: number | null;
    storageQuotaGb?: number | null;
    maxFileSizeMb?: number | null;
    maxProfiles?: number | null;
    maxCollabsPerPost?: number | null;
    maxAgencyMembers?: number | null;
    trialDays?: number | null;
    graceDays?: number | null;
    customDomainAllowed?: boolean | null;
    coStreamingAllowed?: boolean | null;
};

export function mergeFansSaasPlans(
    overrides: FansSaasPlanDbOverride[] = [],
): Record<FansSaasPlanId, FansSaasPlanDefinition> {
    const result: Record<FansSaasPlanId, FansSaasPlanDefinition> = {
        starter: { ...FANS_SAAS_PLANS.starter, features: [...FANS_SAAS_PLANS.starter.features] },
        creator: { ...FANS_SAAS_PLANS.creator, features: [...FANS_SAAS_PLANS.creator.features] },
        studio: { ...FANS_SAAS_PLANS.studio, features: [...FANS_SAAS_PLANS.studio.features] },
    };

    for (const row of overrides) {
        const id = normalizeFansSaasPlanId(row.id);
        if (row.id !== id) continue;
        const base = result[id];
        const storageGb = typeof row.storageQuotaGb === 'number' && row.storageQuotaGb > 0
            ? row.storageQuotaGb
            : Math.round(base.storageQuotaBytes / 1024 ** 3);
        const maxFileMb = typeof row.maxFileSizeMb === 'number' && row.maxFileSizeMb > 0
            ? row.maxFileSizeMb
            : Math.round(base.maxFileSizeBytes / 1024 ** 2);
        const maxProfiles = typeof row.maxProfiles === 'number' && row.maxProfiles > 0
            ? row.maxProfiles
            : base.maxProfiles;

        result[id] = {
            ...base,
            name: row.name?.trim() || base.name,
            priceMonthlyUsd: typeof row.priceMonthlyUsd === 'number' && row.priceMonthlyUsd >= 1
                ? row.priceMonthlyUsd
                : base.priceMonthlyUsd,
            storageQuotaBytes: storageGb * 1024 * 1024 * 1024,
            maxFileSizeBytes: maxFileMb * 1024 * 1024,
            storageLabel: id === 'studio' ? `${storageGb} GB compartidos` : `${storageGb} GB incluidos`,
            maxProfiles,
            maxAiProfiles: id === 'starter' ? 0 : maxProfiles,
            maxCollabsPerPost: typeof row.maxCollabsPerPost === 'number' && row.maxCollabsPerPost >= 1
                ? row.maxCollabsPerPost
                : base.maxCollabsPerPost,
            maxAgencyMembers: typeof row.maxAgencyMembers === 'number' && row.maxAgencyMembers >= 1
                ? row.maxAgencyMembers
                : base.maxAgencyMembers,
            trialDays: typeof row.trialDays === 'number' && row.trialDays >= 0
                ? row.trialDays
                : base.trialDays,
            graceDays: typeof row.graceDays === 'number' && row.graceDays >= 0
                ? row.graceDays
                : base.graceDays,
            customDomainAllowed: typeof row.customDomainAllowed === 'boolean'
                ? row.customDomainAllowed
                : base.customDomainAllowed,
            coStreamingAllowed: typeof row.coStreamingAllowed === 'boolean'
                ? row.coStreamingAllowed
                : base.coStreamingAllowed,
        };
    }

    return result;
}

export function normalizeFansSaasPlanId(raw?: string | null): FansSaasPlanId {
    if (raw === 'studio') return 'studio';
    if (raw === 'creator' || raw === 'pro') return 'creator';
    return 'starter';
}

export function getFansSaasPlan(
    raw?: string | null,
    plansMap: Record<FansSaasPlanId, FansSaasPlanDefinition> = FANS_SAAS_PLANS,
) {
    return plansMap[normalizeFansSaasPlanId(raw)];
}

export type ResolvedCreatorBillingState = {
    effectiveStatus: FansCreatorBillingStatus;
    planId: FansSaasPlanId;
    daysRemaining: number | null;
    trialEndsAt: string | null;
    graceEndsAt: string | null;
    expiresAt: string | null;
    trialConsumed: boolean;
    canAppearInExplore: boolean;
    canPublishAndSell: boolean;
    canFansKeepExistingAccess: true;
};

export function resolveCreatorBillingState(
    profile: {
        saasPlan?: string | null;
        saasStatus?: string | null;
        saasExpiresAt?: Date | string | null;
        saasTrialEndsAt?: Date | string | null;
        saasGraceEndsAt?: Date | string | null;
        saasTrialConsumed?: boolean | null;
        verificationStatus?: string | null;
        isPublished?: boolean | null;
    },
    now: Date = new Date(),
    graceDays: number = FANS_GRACE_DAYS,
    studioCoverage?: { active: boolean; expiresAt?: Date | null; graceEndsAt?: Date | null } | null,
): ResolvedCreatorBillingState {
    const planId = studioCoverage?.active ? 'studio' : normalizeFansSaasPlanId(profile.saasPlan);
    const toDate = (v?: Date | string | null): Date | null => {
        if (!v) return null;
        const d = v instanceof Date ? v : new Date(v);
        return Number.isNaN(d.getTime()) ? null : d;
    };

    const expiresAt = toDate(profile.saasExpiresAt);
    const trialEndsAt = toDate(profile.saasTrialEndsAt);
    const explicitGraceEndsAt = toDate(profile.saasGraceEndsAt);
    const verified = profile.verificationStatus === 'verified';
    const isPublished = profile.isPublished !== false;
    const trialConsumed = Boolean(profile.saasTrialConsumed);

    const buildResult = (
        effectiveStatus: FansCreatorBillingStatus,
        deadline: Date | null,
        graceEnd: Date | null,
    ): ResolvedCreatorBillingState => {
        const msLeft = deadline ? deadline.getTime() - now.getTime() : null;
        const daysRemaining = msLeft !== null ? Math.max(0, Math.ceil(msLeft / 86_400_000)) : null;
        const canCommercialize = effectiveStatus === 'trialing' || effectiveStatus === 'active' || effectiveStatus === 'grace';
        return {
            effectiveStatus,
            planId,
            daysRemaining,
            trialEndsAt: trialEndsAt ? trialEndsAt.toISOString() : null,
            graceEndsAt: graceEnd ? graceEnd.toISOString() : null,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
            trialConsumed,
            canAppearInExplore: verified && isPublished && canCommercialize,
            canPublishAndSell: canCommercialize,
            canFansKeepExistingAccess: true,
        };
    };

    if (profile.verificationStatus === 'suspended' || profile.saasStatus === 'suspended') {
        return buildResult('suspended', null, null);
    }

    if (verified && studioCoverage?.active) {
        return buildResult(
            'active',
            studioCoverage.expiresAt ?? expiresAt,
            studioCoverage.graceEndsAt ?? explicitGraceEndsAt,
        );
    }

    if (profile.saasStatus === 'paused') {
        return buildResult('paused', expiresAt, explicitGraceEndsAt);
    }

    if (profile.saasStatus === 'pending_verification' || (!verified && profile.saasStatus !== 'active')) {
        return buildResult('pending_verification', null, null);
    }

    if (profile.saasStatus === 'trialing') {
        const deadline = trialEndsAt ?? expiresAt;
        if (deadline && now <= deadline) {
            const graceEnd = explicitGraceEndsAt ?? new Date(deadline.getTime() + graceDays * 86_400_000);
            return buildResult('trialing', deadline, graceEnd);
        }
        if (deadline) {
            const graceEnd = explicitGraceEndsAt ?? new Date(deadline.getTime() + graceDays * 86_400_000);
            if (now <= graceEnd) {
                return buildResult('grace', graceEnd, graceEnd);
            }
            return buildResult('paused', deadline, graceEnd);
        }
        return buildResult('paused', null, null);
    }

    // Active (paid or legacy verified active)
    if (!expiresAt || now <= expiresAt) {
        const graceEnd = expiresAt
            ? (explicitGraceEndsAt ?? new Date(expiresAt.getTime() + graceDays * 86_400_000))
            : null;
        return buildResult('active', expiresAt, graceEnd);
    }

    const graceEnd = explicitGraceEndsAt ?? new Date(expiresAt.getTime() + graceDays * 86_400_000);
    if (now <= graceEnd) {
        return buildResult('grace', graceEnd, graceEnd);
    }

    return buildResult('paused', expiresAt, graceEnd);
}

export const FANS_STUDIO_EXTRA_PROFILE_ADDON = {
    id: 'studio_extra_profile',
    name: 'Perfil adicional en Estudio (+100 GB)',
    priceUsd: 15,
    extraProfiles: 1,
    extraStorageBytes: 100 * 1024 * 1024 * 1024,
    description: 'Suma 1 perfil de creador adicional y +100 GB compartidos al plan Estudio / Agencia.',
} as const;

export const FANS_FEATURED_BOOSTS = [
    {
        id: 'boost_7d',
        name: 'Destacado 7 días en Explorar',
        days: 7,
        priceUsd: 15,
        description: 'Aparece en la vitrina principal de Explorar durante 7 días.',
    },
    {
        id: 'boost_30d',
        name: 'Destacado 30 días en Explorar',
        days: 30,
        priceUsd: 45,
        description: 'Presencia destacada todo el mes para captar nuevos suscriptores.',
    },
] as const;

export const FANS_PREPAID_PACKS: ReadonlyArray<{
    id: string;
    name: string;
    priceUsd: number;
    storageBytesAdded: number;
    streamingMinutesAdded: number;
    broadcastCreditsAdded: number;
    description: string;
}> = [];

export function formatFansMoney(amount: number, currency: FansCurrencyCode = 'CLP'): string {
    const meta = FANS_CURRENCY_META[currency] ?? FANS_CURRENCY_META.CLP;
    if (currency === 'USD') {
        const formatted = new Intl.NumberFormat('en-US', {
            minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
            maximumFractionDigits: 2,
        }).format(amount);
        return `US$${formatted}`;
    }
    return new Intl.NumberFormat(meta.locale, {
        style: 'currency',
        currency: meta.code,
        maximumFractionDigits: currency === 'CLP' || currency === 'COP' || currency === 'ARS' ? 0 : 2,
    }).format(amount);
}

export function estimateGatewayFeeRate(contentLane: FansContentLane): number {
    return contentLane === 'adult_verified' ? 0.125 : 0.039;
}

export function calculateFansSavingsComparison(input: {
    grossMonthlySalesUsd: number;
    saasPlanId: FansSaasPlanId | string;
    contentLane: FansContentLane;
    plansMap?: Record<FansSaasPlanId, FansSaasPlanDefinition>;
}) {
    const gross = Math.max(0, input.grossMonthlySalesUsd);
    const plan = getFansSaasPlan(input.saasPlanId, input.plansMap);
    const gatewayRate = estimateGatewayFeeRate(input.contentLane);
    const estimatedGatewayFeeUsd = Math.round(gross * gatewayRate * 100) / 100;
    const simpleFansNetUsd = Math.round((gross - estimatedGatewayFeeUsd - plan.priceMonthlyUsd) * 100) / 100;
    const onlyFansOrFanvueFeeUsd = Math.round(gross * 0.2 * 100) / 100;
    const competitorNetUsd = Math.round((gross - onlyFansOrFanvueFeeUsd) * 100) / 100;
    const monthlyDifferenceUsd = Math.round((simpleFansNetUsd - competitorNetUsd) * 100) / 100;

    return {
        grossMonthlySalesUsd: gross,
        simpleCommissionUsd: 0,
        gatewayRatePct: Math.round(gatewayRate * 1000) / 10,
        estimatedGatewayFeeUsd,
        saasPlanMonthlyUsd: plan.priceMonthlyUsd,
        simpleFansNetUsd,
        competitorFeePct: 20,
        competitorNetUsd,
        monthlyDifferenceUsd,
    };
}

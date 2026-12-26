import { useCallback, useEffect, useState } from 'react';

export type FansCurrencyCode = 'CLP' | 'USD' | 'MXN' | 'COP' | 'ARS' | 'BRL' | 'PEN';
export type FansCreatorKind = 'human_verified' | 'ai_virtual' | 'ai_authorized_twin';
export type FansContentLane = 'sfw' | 'adult_verified';
export type FansSaasPlanId = 'starter' | 'creator' | 'studio';
export type FansAgencyRole = 'owner' | 'manager' | 'chatter' | 'editor' | 'accounting';
export type FansCreatorBillingStatus =
    | 'pending_verification'
    | 'trialing'
    | 'active'
    | 'grace'
    | 'paused'
    | 'suspended';

export type FansCreatorBillingState = {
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

export const FANS_CURRENCY_RATES: Record<FansCurrencyCode, { code: FansCurrencyCode; locale: string; usdRate: number; label: string }> = {
    USD: { code: 'USD', locale: 'en-US', usdRate: 1, label: 'USD $' },
    CLP: { code: 'CLP', locale: 'es-CL', usdRate: 950, label: 'CLP $' },
    MXN: { code: 'MXN', locale: 'es-MX', usdRate: 19, label: 'MXN $' },
    COP: { code: 'COP', locale: 'es-CO', usdRate: 4200, label: 'COP $' },
    ARS: { code: 'ARS', locale: 'es-AR', usdRate: 1100, label: 'ARS $' },
    BRL: { code: 'BRL', locale: 'pt-BR', usdRate: 5.5, label: 'BRL R$' },
    PEN: { code: 'PEN', locale: 'es-PE', usdRate: 3.7, label: 'PEN S/' },
};

const COUNTRY_TO_CURRENCY: Record<string, FansCurrencyCode> = {
    CL: 'CLP',
    MX: 'MXN',
    AR: 'ARS',
    CO: 'COP',
    BR: 'BRL',
    PE: 'PEN',
};

export function resolveLocalCurrencyForCountry(countryCode?: string | null): FansCurrencyCode {
    if (!countryCode) return 'CLP';
    return COUNTRY_TO_CURRENCY[countryCode.trim().toUpperCase()] ?? 'CLP';
}

const CURRENCY_BY_TIME_ZONE: [RegExp, FansCurrencyCode][] = [
    [/^(America\/(Santiago|Punta_Arenas|Coyhaique)|Pacific\/Easter)$/, 'CLP'],
    [/^America\/(Mexico_City|Monterrey|Merida|Cancun|Chihuahua|Ciudad_Juarez|Ojinaga|Hermosillo|Mazatlan|Bahia_Banderas|Tijuana|Matamoros)$/, 'MXN'],
    [/^America\/(Argentina\/.+|Buenos_Aires|Cordoba|Mendoza|Jujuy|Catamarca)$/, 'ARS'],
    [/^America\/Bogota$/, 'COP'],
    [/^America\/Lima$/, 'PEN'],
    [/^America\/(Sao_Paulo|Bahia|Fortaleza|Recife|Maceio|Belem|Santarem|Araguaina|Manaus|Boa_Vista|Porto_Velho|Rio_Branco|Eirunepe|Cuiaba|Campo_Grande|Noronha)$/, 'BRL'],
];

/** Moneda del país según la zona horaria del equipo; dólares si no es uno de los nuestros. */
export function currencyForTimeZone(timeZone?: string | null): FansCurrencyCode {
    return CURRENCY_BY_TIME_ZONE.find(([zone]) => zone.test(timeZone ?? ''))?.[1] ?? 'USD';
}

let fxLoadPromise: Promise<boolean> | null = null;

export function loadLiveFansFxRates(): Promise<boolean> {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (fxLoadPromise) return fxLoadPromise;
    fxLoadPromise = fansFetch<{ rates?: Partial<Record<FansCurrencyCode, number>> }>('/api/fans/fx-rates')
        .then((res) => {
            if (!res.ok || !res.rates) return false;
            (Object.keys(res.rates) as FansCurrencyCode[]).forEach((code) => {
                const val = res.rates?.[code];
                if (typeof val === 'number' && Number.isFinite(val) && val > 0 && FANS_CURRENCY_RATES[code]) {
                    FANS_CURRENCY_RATES[code].usdRate = code === 'USD' ? 1 : val;
                }
            });
            return true;
        })
        .catch(() => false);
    return fxLoadPromise;
}

export function convertFansAmount(
    amount: number,
    fromCurrency: FansCurrencyCode,
    toCurrency: FansCurrencyCode,
): number {
    if (fromCurrency === toCurrency) return amount;
    const srcMeta = FANS_CURRENCY_RATES[fromCurrency] ?? FANS_CURRENCY_RATES.USD;
    const dstMeta = FANS_CURRENCY_RATES[toCurrency] ?? FANS_CURRENCY_RATES.USD;
    const raw = (amount / srcMeta.usdRate) * dstMeta.usdRate;
    if (toCurrency === 'CLP' || toCurrency === 'COP' || toCurrency === 'ARS') {
        return Math.round(raw);
    }
    return Math.round(raw * 100) / 100;
}

export function formatFansMoney(amount: number, currency: FansCurrencyCode = 'USD'): string {
    const meta = FANS_CURRENCY_RATES[currency] ?? FANS_CURRENCY_RATES.USD;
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

export function formatApproximateCurrency(
    amount: number,
    sourceCurrency: FansCurrencyCode,
    displayCurrency: FansCurrencyCode,
): string {
    const formattedOrigin = formatFansMoney(amount, sourceCurrency);
    if (sourceCurrency === displayCurrency) return formattedOrigin;
    const converted = convertFansAmount(amount, sourceCurrency, displayCurrency);
    return `${formatFansMoney(converted, displayCurrency)} (~${formattedOrigin})`;
}

const DISPLAY_CURRENCY_STORAGE_KEY = 'simplefans:display-currency';
const DISPLAY_CURRENCY_EVENT = 'simplefans:currency-changed';

/** La moneda que eligió la persona o, si no ha elegido, la de su país. */
export function useFansDisplayCurrency(): [FansCurrencyCode, (next: FansCurrencyCode) => void] {
    const [currency, setCurrencyState] = useState<FansCurrencyCode>('USD');

    useEffect(() => {
        try {
            const saved = window.localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY) as FansCurrencyCode | null;
            if (saved && saved in FANS_CURRENCY_RATES) setCurrencyState(saved);
            else setCurrencyState(currencyForTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone));
        } catch {
            // Ignore storage access failures
        }
        const onCustom = (ev: Event) => {
            const next = (ev as CustomEvent<FansCurrencyCode>).detail;
            if (next && next in FANS_CURRENCY_RATES) setCurrencyState(next);
        };
        const onStorage = (ev: StorageEvent) => {
            if (ev.key === DISPLAY_CURRENCY_STORAGE_KEY && ev.newValue && ev.newValue in FANS_CURRENCY_RATES) {
                setCurrencyState(ev.newValue as FansCurrencyCode);
            }
        };
        window.addEventListener(DISPLAY_CURRENCY_EVENT, onCustom);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener(DISPLAY_CURRENCY_EVENT, onCustom);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    const setCurrency = useCallback((next: FansCurrencyCode) => {
        if (!(next in FANS_CURRENCY_RATES)) return;
        setCurrencyState(next);
        try {
            window.localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, next);
            window.dispatchEvent(new CustomEvent<FansCurrencyCode>(DISPLAY_CURRENCY_EVENT, { detail: next }));
        } catch {
            // Ignore storage access failures
        }
    }, []);

    return [currency, setCurrency];
}

export function formatBytes(bytes: number): string {
    if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
    if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export type FansManualPaymentProviderId = 'bank_transfer' | 'payment_link';
export type FansPaymentProviderId = 'mercadopago' | 'usdc_direct' | FansManualPaymentProviderId;
export type FansUsdcNetworkId = 'base' | 'polygon' | 'arbitrum' | 'optimism' | 'solana';

export type FansPaymentOption = {
    id: FansPaymentProviderId;
    label: string;
    description: string;
    available: boolean;
    unavailableReason?: string;
    /** Costo del medio de pago (SimpleFans no cobra comisión). */
    feeLabel?: string;
    /** automatic: se confirma solo · manual: el creador confirma con el comprobante. */
    confirmation?: 'automatic' | 'manual';
    network?: FansUsdcNetworkId;
    networkLabel?: string;
    walletAddress?: string;
};

export type FansBankTransferData = {
    bank: string;
    accountType: string;
    accountNumber: string;
    holderName: string;
    holderRut: string;
    holderEmail: string;
    alias?: string;
    /** Moneda de la cuenta bancaria (el fan ve el equivalente aproximado). */
    currency?: FansCurrencyCode;
};

/** Equivalente aproximado que el fan transfiere en la moneda de la cuenta del creador. */
export type FansManualLocalAmount = {
    localAmount: number;
    localCurrency: FansCurrencyCode;
    fxRate: number;
    fxUpdatedAt: string;
};

export const FANS_PREPAID_OPTIONS = [
    { months: 1, discountPct: 0 },
    { months: 3, discountPct: 10 },
    { months: 6, discountPct: 15 },
    { months: 12, discountPct: 20 },
] as const;

/** Misma fórmula que el servidor (quotePrepaidSubscription), solo para mostrar el total. */
export function quoteFansPrepaid(monthlyPrice: number, months: number): number {
    const option = FANS_PREPAID_OPTIONS.find((o) => o.months === months) ?? FANS_PREPAID_OPTIONS[0];
    const gross = Math.max(1, Math.round(monthlyPrice)) * option.months;
    return Math.max(1, Math.round(gross * (1 - option.discountPct / 100)));
}

export type FansManualOrderStatus = {
    id: string;
    provider: FansPaymentProviderId;
    status: 'pending' | 'approved' | 'declined' | string;
    amount: number;
    currency: FansCurrencyCode;
    reference: string;
    proofSubmittedAt: string | null;
    rejectionReason: string | null;
    paidAt: string | null;
};

export type FansManualPaymentReviewItem = {
    id: string;
    orderKind: string;
    provider: FansManualPaymentProviderId;
    providerLabel: string;
    status: 'pending' | 'approved' | 'declined' | string;
    amount: number;
    currency: FansCurrencyCode;
    reference: string;
    local: FansManualLocalAmount | null;
    /** Fecha hasta la que el fan tiene acceso provisional (pago aún sin confirmar). */
    provisionalUntil: string | null;
    payerName: string;
    payerEmail: string;
    title: string;
    prepaidMonths: number;
    hasProof: boolean;
    proofSubmittedAt: string | null;
    rejectionReason: string | null;
    reviewedAt: string | null;
    createdAt: string;
};

export type FansUsdcNetworkConfig = {
    id: FansUsdcNetworkId;
    label: string;
    chainId: number | null;
    explorerTxPrefix: string;
    decimals: number;
};

export type FansPlatformBillingConfig = {
    mercadoPagoConfigured: boolean;
    mercadoPagoCurrency: FansCurrencyCode;
    treasuryUsdcAddress: string | null;
    treasuryUsdcNetwork: FansUsdcNetworkId;
    treasuryUsdcNetworkLabel: string;
    platformPaymentOptions: FansPaymentOption[];
};

export type FansCheckoutInitResult =
    | {
        ok: true;
        mode: 'mercadopago_redirect';
        orderId: string;
        preferenceId: string;
        checkoutUrl: string;
        amount: number;
        currency: FansCurrencyCode;
    }
    | {
        ok: true;
        mode: 'usdc_direct';
        orderId: string;
        amount: number;
        currency: FansCurrencyCode;
        amountUsd: number;
        network: FansUsdcNetworkId;
        networkLabel: string;
        walletAddress: string;
        tokenSymbol: 'USDC';
        tokenContract: string;
        explorerTxPrefix: string;
        decimals: number;
    }
    | {
        ok: true;
        mode: 'manual';
        provider: FansManualPaymentProviderId;
        providerLabel: string;
        orderId: string;
        reference: string;
        amount: number;
        currency: FansCurrencyCode;
        local?: FansManualLocalAmount | null;
        bankTransferData: FansBankTransferData | null;
        paymentLinkUrl: string | null;
    }
    | {
        ok: true;
        mode: 'immediate';
        profile?: unknown;
    }
    | {
        ok: true;
        alreadyUnlocked: true;
    };

export type FansCreatorSummary = {
    id: string;
    handle: string;
    displayName: string;
    headline?: string | null;
    bio?: string | null;
    category: string;
    countryCode: string;
    currency: FansCurrencyCode;
    avatarUrl?: string | null;
    coverUrl?: string | null;
    creatorKind: FansCreatorKind;
    creatorKindBadge: string;
    isAiProfile: boolean;
    verificationStatus: string;
    contentLane: FansContentLane;
    billingState?: FansCreatorBillingState;
    aiDisclosureText?: string | null;
    aiAssistantEnabled?: boolean;
    customDomain?: string | null;
    customDomainVerified?: boolean;
    agendaSlug?: string | null;
    linkInBioTheme?: {
        accentColor?: string;
        layoutStyle?: 'editorial' | 'cards' | 'minimal';
        ctaLabel?: string;
        externalLinks?: Array<{ label: string; url: string }>;
    };
    followersCount: number;
    subscribersCount: number;
    activity?: { newSubscribersLast7d: number; postsLast30d: number };
    followingByMe?: boolean;
    subscribedByMe?: boolean;
    isOwner?: boolean;
    mpConnected?: boolean;
    mpUserId?: string | null;
    mpSiteCurrency?: FansCurrencyCode | null;
    usdcConnected?: boolean;
    usdcWalletAddress?: string | null;
    usdcNetwork?: FansUsdcNetworkId | null;
    paymentOptions?: FansPaymentOption[];
    // Solo presentes en el Studio (perfil propio).
    acceptsTransfer?: boolean;
    bankTransferData?: FansBankTransferData | null;
    acceptsPaymentLink?: boolean;
    paymentLinkUrl?: string | null;
    prepaidPlansEnabled?: boolean;
};

export type FansPostMediaItem = {
    id: string;
    mediaType: 'image' | 'video' | 'audio';
    mimeType: string;
    width?: number | null;
    height?: number | null;
    durationSeconds?: number | null;
    isFreePreview?: boolean;
    previewUrl: string;
    url: string | null;
};

export type FansCollectionSummary = {
    id: string;
    title: string;
    description: string;
    priceAmount: number;
    currency: FansCurrencyCode;
    salesCount: number;
    itemsCount: number;
    unlockedCount?: number;
    alreadyOwned?: boolean;
    coverUrl?: string | null;
    vaultItemIds?: string[];
    isActive?: boolean;
};

export type FansVipPass = {
    id: string;
    code: string;
    label: string;
    durationHours: number;
    maxRedemptions: number;
    redemptionsCount: number;
    expiresAt?: string | null;
    isActive: boolean;
    createdAt: string;
};

export type FansQuickReply = {
    id: string;
    title: string;
    body: string;
    sortOrder: number;
};

export type FansAgendaIntegration = {
    slug: string;
    displayName: string;
    headline?: string | null;
    bookingUrl: string;
    services: Array<{
        id: string;
        name: string;
        description?: string | null;
        durationMinutes: number;
        price: number;
        currency: string;
        isOnline: boolean;
        isPresential: boolean;
    }>;
};

/** Fondos para las historias de solo texto. El id es el que guarda la historia. */
export const FANS_STORY_BACKGROUNDS = [
    { id: 'ocean', label: 'Azul', color: '#1450A3' },
    { id: 'midnight', label: 'Violeta', color: '#5B3BA8' },
    { id: 'sunset', label: 'Rojo', color: '#B93A2B' },
    { id: 'emerald', label: 'Verde', color: '#0E6B4A' },
    { id: 'graphite', label: 'Negro', color: '#1A1A1D' },
] as const;

export function resolveStoryBackground(id?: string | null): string {
    return (FANS_STORY_BACKGROUNDS.find((background) => background.id === id) ?? FANS_STORY_BACKGROUNDS[0]).color;
}

export type FansFeedPost = {
    id: string;
    postType: 'feed' | 'video' | 'reel' | 'story';
    caption: string;
    tags: string[];
    visibility: 'public_sfw' | 'followers_free' | 'subscribers_only' | 'ppv';
    minTierId?: string | null;
    minTierName?: string | null;
    entryTierPriceAmount?: number | null;
    entryTierCurrency?: string | null;
    ppvPriceAmount: number;
    freePreviewCount?: number;
    currency: FansCurrencyCode;
    contentLane: FansContentLane;
    moderationStatus: string;
    isPinned: boolean;
    scheduledFor?: string | null;
    goalTitle?: string | null;
    goalTargetAmount?: number;
    goalRaisedAmount?: number;
    expiresAt?: string | null;
    interactive?: { question?: string; options?: Array<{ key: string; label: string }>; bgGradient?: string } | null;
    pollVoteCounts?: Record<string, number>;
    myStoryVote?: string | null;
    likesCount: number;
    commentsCount: number;
    unlocksCount: number;
    viewsCount?: number;
    likedByMe: boolean;
    bookmarkedByMe?: boolean;
    isUnlocked: boolean;
    createdAt: string;
    creator: FansCreatorSummary;
    collaborators: Array<{
        id: string;
        profileId: string;
        handle: string;
        displayName: string;
        avatarUrl?: string | null;
        creatorKind: FansCreatorKind;
        roleLabel: string;
        revenueSharePct: number;
        consentStatus: string;
    }>;
    media: FansPostMediaItem[];
    recentComments: Array<{
        id: string;
        parentCommentId?: string | null;
        authorName: string;
        body: string;
        likesCount?: number;
        likedByMe?: boolean;
        createdAt: string;
    }>;
};

export type FansTier = {
    id: string;
    name: string;
    description?: string | null;
    priceAmount: number;
    currency: FansCurrencyCode;
    billingPeriodDays: number;
    trialDays?: number;
    perksJson: string[];
};

export type FansLiveBroadcaster = {
    peerId: string;
    role: 'host' | 'cohost';
    hasVideo: boolean;
    hasAudio: boolean;
    screenShare?: boolean;
};

export type FansLiveRoom = {
    id: string;
    title: string;
    hostProfileId: string;
    hostHandle: string;
    hostDisplayName: string;
    hostAvatarUrl: string | null;
    hostUserId?: string;
    coHostHandle: string | null;
    coHostDisplayName: string | null;
    coHostUserId?: string | null;
    coHostSharePct: number;
    contentLane: FansContentLane;
    isAiProfile: boolean;
    currency: FansCurrencyCode;
    goalTitle: string;
    goalAmount: number;
    raisedAmount: number;
    viewersCount: number;
    broadcasters?: FansLiveBroadcaster[];
    status: 'live' | 'ended';
    hostPaymentOptions?: FansPaymentOption[];
    messages: Array<{
        id: string;
        senderName: string;
        body: string;
        tipAmount?: number;
        currency?: FansCurrencyCode;
        createdAt: string;
    }>;
};

export type FansTipMenuItem = {
    id: string;
    title: string;
    description?: string | null;
    priceAmount: number;
    currency: FansCurrencyCode;
};

export type FansNotification = {
    id: string;
    actorHandle?: string | null;
    kind: string;
    title: string;
    body: string;
    href?: string | null;
    isRead: boolean;
    createdAt: string;
};

export type FansCrmFan = {
    userId: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
    ltvAmount: number;
    isActiveSub: boolean;
    isExpiringSoon: boolean;
    daysLeft: number | null;
    tierName: string | null;
    isFollower: boolean;
    unlocksCount: number;
    lastPurchaseAt?: string | null;
    note?: string;
};

export type FansAnalyticsSummary = {
    byType: { subscription: number; ppv: number; tip: number; custom_request: number };
    dailySeries: Array<{ dateIso: string; dayLabel: string; gross: number; net: number }>;
    dailySeries30d?: Array<{ dateIso: string; dayLabel: string; gross: number; net: number }>;
    activeSubscribers: number;
    monthNet?: number;
    newSubscribersThisMonth?: number;
    pendingManualPayments?: number;
    renewalRatePct: number;
    topPosts: Array<{
        id: string;
        caption: string;
        postType: string;
        visibility: string;
        likesCount: number;
        unlocksCount: number;
        goalRaisedAmount: number;
    }>;
};

export type FansUpsellTier = {
    tierId: string;
    tierName: string;
    originalPrice: number;
    discountedPrice: number;
    creditApplied: number;
    currency: FansCurrencyCode;
    postId: string;
};

export async function captureVideoPosterBase64(file: File): Promise<string | null> {
    if (typeof document === 'undefined' || !file.type.startsWith('video/')) return null;
    return new Promise((resolve) => {
        const video = document.createElement('video');
        const url = URL.createObjectURL(file);
        video.preload = 'metadata';
        video.muted = true;
        video.playsInline = true;
        video.src = url;
        const done = (result: string | null) => {
            URL.revokeObjectURL(url);
            resolve(result);
        };
        video.onloadeddata = () => {
            try {
                video.currentTime = Math.min(0.4, (video.duration || 1) / 3);
            } catch {
                // Ignore seek error and capture frame 0
            }
        };
        video.onseeked = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth || 540;
                canvas.height = video.videoHeight || 720;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                    done(canvas.toDataURL('image/png'));
                    return;
                }
            } catch {
                // Fall through
            }
            done(null);
        };
        video.onerror = () => done(null);
        setTimeout(() => done(null), 2500);
    });
}

export async function confirmMercadoPagoRedirectFromUrl(searchString: string): Promise<{
    handled: boolean;
    ok?: boolean;
    message?: string;
    upsellTier?: FansUpsellTier | null;
}> {
    if (!searchString) return { handled: false };
    const params = new URLSearchParams(searchString);
    const orderId = params.get('fans_order')?.trim();
    if (!orderId) return { handled: false };

    const paymentId = (params.get('payment_id') || params.get('collection_id') || '').trim();
    const mpStatus = (params.get('status') || params.get('collection_status') || '').trim().toLowerCase();

    if (!paymentId || paymentId === 'null') {
        if (mpStatus === 'null' || mpStatus === 'rejected' || mpStatus === 'failure') {
            return {
                handled: true,
                ok: false,
                message: 'El pago en Mercado Pago no fue completado.',
            };
        }
        return {
            handled: true,
            ok: false,
            message: 'Tu pago está pendiente de confirmación de Mercado Pago.',
        };
    }

    const res = await fansFetch<{
        order?: { orderKind?: string };
        upsellTier?: FansUpsellTier | null;
    }>(`/api/fans/checkout/orders/${orderId}/confirm-mp`, {
        method: 'POST',
        body: JSON.stringify({ paymentId }),
    });

    if (!res.ok) {
        return {
            handled: true,
            ok: false,
            message: res.error || 'No pudimos confirmar tu pago con Mercado Pago.',
        };
    }

    return {
        handled: true,
        ok: true,
        message: 'Pago confirmado directamente con Mercado Pago.',
        upsellTier: res.upsellTier ?? null,
    };
}

const trackedPostViews = new Set<string>();

export function trackFansPostView(postId: string): void {
    if (typeof window === 'undefined' || !postId || trackedPostViews.has(postId)) return;
    trackedPostViews.add(postId);
    void fetch(`/api/fans/posts/${encodeURIComponent(postId)}/view`, {
        method: 'POST',
        credentials: 'include',
    }).catch(() => {
        // Non-blocking analytics ping
    });
}

export async function fansFetch<T = any>(path: string, init?: RequestInit): Promise<T & { ok?: boolean; error?: string; code?: string }> {
    try {
        const res = await fetch(path, {
            credentials: 'include',
            headers: {
                ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
                ...(init?.headers ?? {}),
            },
            ...init,
        });
        const data = await res.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor' }));
        if (!res.ok) {
            return { ok: false, error: data?.error || `Error HTTP ${res.status}`, ...data } as T & { ok?: boolean; error?: string; code?: string };
        }
        return data;
    } catch {
        return { ok: false, error: 'No se pudo conectar con la API local.' } as T & { ok?: boolean; error?: string; code?: string };
    }
}

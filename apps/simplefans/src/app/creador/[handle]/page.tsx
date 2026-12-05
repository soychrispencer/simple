'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconBan,
    IconCalendar,
    IconCheck,
    IconCoin,
    IconDots,
    IconExternalLink,
    IconFlag,
    IconGift,
    IconLayoutGrid,
    IconLayoutList,
    IconLock,
    IconMessageCircle,
    IconMovie,
    IconPackage,
    IconSparkles,
    IconUsers,
    IconWorld,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    formatApproximateCurrency,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansAgendaIntegration,
    type FansCollectionSummary,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansFeedPost,
    type FansPaymentOption,
    type FansTier,
    type FansTipMenuItem,
    type FansUpsellTier,
} from '@/lib/fans-api';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { AiDisclosureBanner, ContentLaneBadge, CreatorKindBadge } from '@/components/creator-badge';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar } from '@/components/fans-ui';
import { FeedPostCard } from '@/components/feed-post-card';
import { SocialPlatformIcon, detectLinkPlatform } from '@/components/social-platform-icon';

function CreatorProfileContent() {
    const params = useParams<{ handle: string }>();
    const searchParams = useSearchParams();
    const router = useRouter();
    const { user, openAuth } = useAuth();

    const handle = params.handle;
    const promoCode = searchParams.get('promo') ?? undefined;
    const passCode = searchParams.get('pass')?.trim().toUpperCase() || undefined;

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [loading, setLoading] = useState(true);
    const [creator, setCreator] = useState<FansCreatorSummary | null>(null);
    const [tiers, setTiers] = useState<FansTier[]>([]);
    const [tipMenu, setTipMenu] = useState<FansTipMenuItem[]>([]);
    const [collections, setCollections] = useState<FansCollectionSummary[]>([]);
    const [agendaIntegration, setAgendaIntegration] = useState<FansAgendaIntegration | null>(null);
    const [posts, setPosts] = useState<FansFeedPost[]>([]);
    const [promoOffer, setPromoOffer] = useState<{
        code: string;
        discountPct: number;
        sourceLabel: string;
        remainingUses?: number | null;
        expiresAt?: string | null;
    } | null>(null);
    const [paymentOptions, setPaymentOptions] = useState<FansPaymentOption[]>([]);
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
    const [activeSection, setActiveSection] = useState<'posts' | 'collections' | 'tiers' | 'tips' | 'custom'>('posts');
    const [postsView, setPostsView] = useState<'list' | 'grid'>('list');
    const [redeemingPass, setRedeemingPass] = useState(false);
    const [previewPost, setPreviewPost] = useState<FansFeedPost | null>(null);
    const [ageGateOpen, setAgeGateOpen] = useState(false);
    const [customPrompt, setCustomPrompt] = useState('');
    const [customOffer, setCustomOffer] = useState('15000');
    const [toast, setToast] = useState<string | null>(null);
    const [upsellOffer, setUpsellOffer] = useState<FansUpsellTier | null>(null);
    const [reportModalOpen, setReportModalOpen] = useState(false);
    const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
    const [reportReason, setReportReason] = useState('undisclosed_ai');
    const [reportDetails, setReportDetails] = useState('');

    const loadProfile = useCallback(async () => {
        setLoading(true);
        const query = promoCode ? `?promo=${encodeURIComponent(promoCode)}` : '';
        const res = await fansFetch<{
            creator: FansCreatorSummary;
            tiers: FansTier[];
            tipMenu: FansTipMenuItem[];
            collections?: FansCollectionSummary[];
            agendaIntegration?: FansAgendaIntegration | null;
            posts: FansFeedPost[];
            promoOffer?: {
                code: string;
                discountPct: number;
                sourceLabel: string;
                remainingUses?: number | null;
                expiresAt?: string | null;
            } | null;
            paymentOptions?: FansPaymentOption[];
        }>(`/api/fans/creators/${handle}${query}`);
        if (res.ok && res.creator) {
            setCreator(res.creator);
            setTiers(res.tiers ?? []);
            setTipMenu(res.tipMenu ?? []);
            setCollections(res.collections ?? []);
            setAgendaIntegration(res.agendaIntegration ?? null);
            setPosts(res.posts ?? []);
            setPromoOffer(res.promoOffer ?? null);
            setPaymentOptions(res.paymentOptions ?? res.creator.paymentOptions ?? []);
            setCustomOffer(String(res.creator.currency === 'USD' ? 25 : 15000));
            if (res.creator.linkInBioTheme?.layoutStyle === 'cards') {
                setPostsView('grid');
            }
            if (res.creator.contentLane === 'adult_verified' && !hasConfirmedAge18()) {
                setAgeGateOpen(true);
            }
        }
        setLoading(false);
    }, [handle, promoCode]);

    async function handleRedeemVipPass(code: string) {
        if (!user) return openAuth('login');
        if (!creator || redeemingPass) return;
        setRedeemingPass(true);
        const res = await fansFetch<{ message?: string; durationHours?: number }>('/api/fans/vip-pass/redeem', {
            method: 'POST',
            body: JSON.stringify({ code, creatorProfileId: creator.id }),
        });
        setRedeemingPass(false);
        if (res.ok) {
            setToast(res.message ?? 'Acceso exclusivo activado sin costo en tu cuenta.');
            window.history.replaceState(null, '', `/creador/${handle}`);
            void loadProfile();
        } else {
            setToast(res.error ?? 'No pudimos activar este acceso exclusivo.');
        }
    }

    useEffect(() => {
        void loadProfile();
    }, [loadProfile]);

    useEffect(() => {
        if (!user || !searchParams.get('fans_order')) return;
        let active = true;
        void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
            if (!active || !res.handled) return;
            setToast(res.message ?? (res.ok ? 'Pago confirmado.' : 'Pago no completado.'));
            if (res.upsellTier) setUpsellOffer(res.upsellTier);
            window.history.replaceState(null, '', `/creador/${handle}`);
            if (res.ok) void loadProfile();
        });
        return () => {
            active = false;
        };
    }, [user, searchParams, handle, loadProfile]);

    // Enlace de recordatorio de renovación (?renovar=1): abre el pago directamente.
    const renewHandledRef = useRef(false);
    useEffect(() => {
        if (renewHandledRef.current || searchParams.get('renovar') !== '1' || !creator || loading) return;
        if (!user) {
            renewHandledRef.current = true;
            openAuth('login');
            return;
        }
        renewHandledRef.current = true;
        window.history.replaceState(null, '', `/creador/${handle}`);
        const activeTiers = tiers;
        if (activeTiers.length === 1) {
            const tier = activeTiers[0];
            setCheckoutTarget({
                kind: 'subscription',
                creator,
                tierId: tier.id,
                tierName: tier.name,
                amount: tier.priceAmount,
                currency: tier.currency,
            });
        } else if (activeTiers.length > 1) {
            setActiveSection('tiers');
            setToast('Elige tu plan para renovar.');
        }
    }, [searchParams, creator, tiers, loading, user, openAuth, handle]);

    async function handleFollow() {
        if (!user) return openAuth('login');
        if (!creator) return;
        const res = await fansFetch<{ following: boolean }>(`/api/fans/follow/${creator.id}`, { method: 'POST' });
        if (res.ok) {
            setCreator((prev) => prev ? {
                ...prev,
                followingByMe: res.following,
                followersCount: prev.followersCount + (res.following ? 1 : -1),
            } : null);
        }
    }

    async function handleOpenDm() {
        if (!user) return openAuth('login');
        if (!creator) return;
        const res = await fansFetch<{ conversation: { id: string } }>('/api/fans/messages/conversations', {
            method: 'POST',
            body: JSON.stringify({ creatorProfileId: creator.id }),
        });
        if (res.ok && res.conversation) {
            router.push(`/mensajes?conv=${res.conversation.id}`);
        }
    }

    async function handleCustomRequest(e: React.FormEvent) {
        e.preventDefault();
        if (!user) return openAuth('login');
        if (!creator || !customPrompt.trim()) return;
        setCheckoutTarget({
            kind: 'custom_request',
            creator,
            prompt: customPrompt.trim(),
            offeredAmount: Math.max(1, Number(customOffer) || 10),
            currency: creator.currency,
            returnPath: `/creador/${creator.handle}`,
        });
    }

    async function handleSubmitReport(e: React.FormEvent) {
        e.preventDefault();
        if (!user) return openAuth('login');
        if (!creator) return;
        const res = await fansFetch('/api/fans/reports', {
            method: 'POST',
            body: JSON.stringify({
                targetProfileId: creator.id,
                reason: reportReason,
                details: reportDetails.trim() || 'Reporte de verificación desde perfil.',
            }),
        });
        if (res.ok) {
            setReportModalOpen(false);
            setReportDetails('');
            setToast('Reporte registrado para revisión de moderación.');
        }
    }

    async function handleBlockCreator() {
        if (!user) return openAuth('login');
        if (!creator || creator.isOwner) return;
        const res = await fansFetch(`/api/fans/profiles/${creator.id}/block`, {
            method: 'POST',
            body: JSON.stringify({}),
        });
        if (res.ok) {
            setToast(`Bloqueaste a @${creator.handle}. Puedes desbloquearlo en Mi cuenta → Seguridad.`);
            setTimeout(() => router.push('/explorar'), 1200);
        } else {
            setToast(res.error || 'No se pudo bloquear este perfil.');
        }
    }

    const themeAccent = creator?.linkInBioTheme?.accentColor?.trim() || undefined;
    const themeLayout = creator?.linkInBioTheme?.layoutStyle ?? 'editorial';
    const customCtaLabel = creator?.linkInBioTheme?.ctaLabel?.trim() || 'Suscribirme';
    const themedStyle = themeAccent
        ? ({
            '--accent': themeAccent,
            '--accent-subtle': `${themeAccent}1f`,
            '--accent-soft': `${themeAccent}33`,
            '--accent-contrast': '#ffffff',
        } as React.CSSProperties)
        : undefined;

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="mx-auto max-w-2xl px-3 sm:px-0 py-4 space-y-4" style={themedStyle}>
                {toast ? (
                    <div
                        className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent)' }}
                    >
                        <span className="flex items-center gap-1.5"><IconCheck size={15} /> {toast}</span>
                        <button type="button" onClick={() => setToast(null)}>Cerrar</button>
                    </div>
                ) : null}

                {upsellOffer && creator ? (
                    <div
                        className="rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: '#10B981', background: 'rgba(16,185,129,0.1)' }}
                    >
                        <div>
                            <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                Descuento por desbloqueo: {formatFansMoney(upsellOffer.creditApplied, upsellOffer.currency)} a favor
                            </div>
                            <div style={{ color: 'var(--fg-muted)' }}>
                                Suscríbete a <strong>{upsellOffer.tierName}</strong> pagando solo{' '}
                                <strong>{formatFansMoney(upsellOffer.discountedPrice, upsellOffer.currency)}</strong> (antes{' '}
                                {formatFansMoney(upsellOffer.originalPrice, upsellOffer.currency)}).
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setCheckoutTarget({
                                    kind: 'subscription',
                                    creator,
                                    tierId: upsellOffer.tierId,
                                    tierName: upsellOffer.tierName,
                                    amount: upsellOffer.discountedPrice,
                                    currency: upsellOffer.currency,
                                    upgradeFromPostId: upsellOffer.postId,
                                    returnPath: `/creador/${creator.handle}`,
                                });
                                setUpsellOffer(null);
                            }}
                            className="h-8 rounded-full px-3.5 text-xs font-bold text-white bg-emerald-600"
                        >
                            Aprovechar descuento
                        </button>
                    </div>
                ) : null}

                {loading ? (
                    <div className="h-80 rounded-3xl border animate-pulse" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }} />
                ) : !creator ? (
                    <div className="rounded-3xl border p-8 text-center" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h1 className="font-bold text-lg mb-1">Perfil @{handle} no encontrado</h1>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Verifica el usuario o vuelve al directorio.</p>
                    </div>
                ) : (
                    <>
                        {/* Hero Card / Link-in-Bio Header */}
                        <section
                            className={`overflow-hidden ${
                                themeLayout === 'minimal'
                                    ? 'rounded-3xl border shadow-none'
                                    : themeLayout === 'cards'
                                        ? 'rounded-3xl border-2 shadow-lg'
                                        : 'rounded-3xl border shadow-sm'
                            }`}
                            style={{
                                borderColor: themeLayout === 'cards' ? 'var(--accent-soft)' : 'var(--border)',
                                background: 'var(--surface)',
                            }}
                        >
                            <div
                                className={`${
                                    themeLayout === 'minimal'
                                        ? 'h-20 sm:h-24'
                                        : themeLayout === 'cards'
                                            ? 'h-36 sm:h-48'
                                            : 'h-32 sm:h-44'
                                } relative overflow-hidden`}
                                style={{
                                    background: themeAccent
                                        ? `linear-gradient(135deg, ${themeAccent}, #0F172A)`
                                        : creator.contentLane === 'adult_verified'
                                            ? 'linear-gradient(135deg, #BE123C, #3B0764)'
                                            : creator.isAiProfile
                                                ? 'linear-gradient(135deg, #6D28D9, #18181B)'
                                                : 'linear-gradient(135deg, #27272A, #09090B)',
                                }}
                            >
                                {creator.coverUrl ? (
                                    <>
                                        <img src={creator.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                                    </>
                                ) : null}
                                {creator.customDomain ? (
                                    <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                                        <IconWorld size={12} /> {creator.customDomain}
                                    </span>
                                ) : null}
                            </div>

                            <div className={`px-4 pb-5 -mt-11 relative ${themeLayout === 'minimal' ? 'text-center' : ''}`}>
                                <div
                                    className={`flex gap-3 mb-3 ${
                                        themeLayout === 'minimal'
                                            ? 'flex-col items-center'
                                            : themeLayout === 'cards'
                                                ? 'flex-col sm:flex-row sm:items-end justify-between'
                                                : 'items-end justify-between'
                                    }`}
                                >
                                    <div
                                        className="rounded-full border-4 border-(--surface) shadow-lg shrink-0"
                                        style={themeLayout === 'cards' ? { boxShadow: '0 0 0 3px var(--accent-soft)' } : undefined}
                                    >
                                        <CreatorAvatar
                                            src={creator.avatarUrl}
                                            name={creator.displayName}
                                            size="xl"
                                            isAi={creator.isAiProfile}
                                        />
                                    </div>
                                    <div
                                        className={`flex items-center gap-1.5 flex-wrap ${
                                            themeLayout === 'minimal' ? 'justify-center' : 'justify-end'
                                        }`}
                                    >
                                        {tiers.length > 0 && !creator.subscribedByMe ? (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (tiers.length === 1) {
                                                        if (!user) return openAuth('login');
                                                        const t = tiers[0];
                                                        setCheckoutTarget({
                                                            kind: 'subscription',
                                                            creator,
                                                            tierId: t.id,
                                                            tierName: t.name,
                                                            amount: t.priceAmount,
                                                            currency: t.currency,
                                                            promoCode: promoOffer?.code ?? promoCode,
                                                        });
                                                    } else {
                                                        setActiveSection('tiers');
                                                    }
                                                }}
                                                className="h-9 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1 shadow-sm"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                {customCtaLabel}
                                            </button>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={handleFollow}
                                            className="h-9 rounded-full px-3.5 text-xs font-bold border transition"
                                            style={{
                                                borderColor: creator.followingByMe ? 'var(--border)' : 'var(--accent)',
                                                background: creator.followingByMe ? 'transparent' : 'var(--accent-subtle)',
                                                color: creator.followingByMe ? 'var(--fg)' : 'var(--accent)',
                                            }}
                                        >
                                            {creator.followingByMe ? 'Siguiendo' : 'Seguir gratis'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleOpenDm}
                                            className="h-9 rounded-full px-3.5 text-xs font-bold border inline-flex items-center gap-1"
                                            style={{ borderColor: 'var(--border)' }}
                                        >
                                            <IconMessageCircle size={15} /> Mensaje
                                        </button>
                                        <div className="relative">
                                            <button
                                                type="button"
                                                onClick={() => setOverflowMenuOpen((o) => !o)}
                                                className="h-9 w-9 rounded-full border flex items-center justify-center transition hover:bg-(--bg-subtle)"
                                                style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                                aria-label="Más opciones"
                                                aria-expanded={overflowMenuOpen}
                                            >
                                                <IconDots size={16} />
                                            </button>
                                            {overflowMenuOpen ? (
                                                <div
                                                    className="absolute right-0 mt-1.5 w-44 rounded-2xl border border-(--border) bg-(--surface) p-1.5 shadow-xl z-40 space-y-0.5 text-xs"
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setOverflowMenuOpen(false);
                                                            setReportModalOpen(true);
                                                        }}
                                                        className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-rose-500 hover:bg-rose-500/10"
                                                    >
                                                        <IconFlag size={14} /> Reportar perfil
                                                    </button>
                                                    {!creator.isOwner ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setOverflowMenuOpen(false);
                                                                void handleBlockCreator();
                                                            }}
                                                            className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 font-medium hover:bg-(--bg-subtle)"
                                                            style={{ color: 'var(--fg-muted)' }}
                                                        >
                                                            <IconBan size={14} /> Bloquear perfil
                                                        </button>
                                                    ) : null}
                                                </div>
                                            ) : null}
                                        </div>
                                    </div>
                                </div>

                                <div className={`space-y-1.5 ${themeLayout === 'minimal' ? 'flex flex-col items-center' : ''}`}>
                                    <div className={`flex items-center gap-2 flex-wrap ${themeLayout === 'minimal' ? 'justify-center' : ''}`}>
                                        <h1 className="text-xl font-extrabold">{creator.displayName}</h1>
                                        <CreatorKindBadge creatorKind={creator.creatorKind} verificationStatus={creator.verificationStatus} />
                                        <ContentLaneBadge lane={creator.contentLane} />
                                    </div>
                                    <div className={`text-xs font-medium flex flex-wrap items-center gap-1.5 ${themeLayout === 'minimal' ? 'justify-center' : ''}`} style={{ color: 'var(--fg-muted)' }}>
                                        <span>@{creator.handle} · {creator.countryCode} · {creator.followersCount} seguidores · {creator.subscribersCount} suscriptores</span>
                                        {paymentOptions.some((o) => o.available) ? (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
                                                Cobro directo: {paymentOptions.filter((o) => o.available).map((o) => o.label).join(' · ')}
                                            </span>
                                        ) : null}
                                        {creator.customDomain ? (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-bold" style={{ color: 'var(--accent)' }}>
                                                <IconWorld size={11} /> {creator.customDomain} {creator.customDomainVerified ? '✓' : ''}
                                            </span>
                                        ) : null}
                                    </div>
                                    {creator.headline ? <p className="text-sm font-semibold pt-1">{creator.headline}</p> : null}
                                    {creator.bio ? (
                                        <p className={`text-xs leading-relaxed ${themeLayout === 'minimal' ? 'max-w-lg mx-auto' : ''}`} style={{ color: 'var(--fg-muted)' }}>
                                            {creator.bio}
                                        </p>
                                    ) : null}

                                    {(creator.linkInBioTheme?.externalLinks ?? []).length > 0 ? (() => {
                                        const allLinks = creator.linkInBioTheme!.externalLinks!;
                                        const socialLinks = allLinks.filter((lnk) => detectLinkPlatform(`${lnk.url} ${lnk.label}`) !== 'web');
                                        const webLinks = allLinks.filter((lnk) => detectLinkPlatform(`${lnk.url} ${lnk.label}`) === 'web');
                                        return (
                                            <div className={`space-y-2 pt-2 ${themeLayout === 'minimal' ? 'flex flex-col items-center' : ''}`}>
                                                {socialLinks.length > 0 ? (
                                                    <div className={`flex flex-wrap gap-1.5 ${themeLayout === 'minimal' ? 'justify-center' : ''}`}>
                                                        {socialLinks.map((lnk, idx) => (
                                                            <a
                                                                key={`${lnk.url}-${idx}`}
                                                                href={lnk.url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="inline-flex items-center gap-1.5 rounded-full border border-(--border) bg-(--bg) px-3 py-1 text-[11px] font-semibold hover:opacity-80 transition"
                                                            >
                                                                <SocialPlatformIcon
                                                                    platform={lnk.label}
                                                                    url={lnk.url}
                                                                    size={13}
                                                                    style={{ color: 'var(--accent)' }}
                                                                />
                                                                <span>{lnk.label}</span>
                                                            </a>
                                                        ))}
                                                    </div>
                                                ) : null}
                                                {webLinks.length > 0 ? (
                                                    <div className={`flex flex-wrap gap-1.5 ${themeLayout === 'minimal' ? 'justify-center' : ''}`}>
                                                        {webLinks.map((lnk, idx) => (
                                                            <a
                                                                key={`${lnk.url}-${idx}`}
                                                                href={lnk.url}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="inline-flex items-center gap-1.5 rounded-full border border-(--border) bg-(--bg) px-3 py-1 text-[11px] font-semibold hover:opacity-80 transition"
                                                            >
                                                                <IconExternalLink size={12} style={{ color: 'var(--accent)' }} />
                                                                <span>{lnk.label}</span>
                                                            </a>
                                                        ))}
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })() : null}

                                    {tiers.some((t) => (t.trialDays ?? 0) > 0) && !creator.subscribedByMe ? (
                                        <div className="pt-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setActiveSection('tiers')}
                                                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-3 py-1 text-[11px] font-bold"
                                            >
                                                <IconSparkles size={13} /> Incluye prueba gratis de {Math.max(...tiers.map((t) => t.trialDays ?? 0))} días · Ver planes →
                                            </button>
                                        </div>
                                    ) : null}

                                    {creator.isAiProfile ? (
                                        <div className="pt-2">
                                            <AiDisclosureBanner text={creator.aiDisclosureText} />
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        </section>

                        {creator.billingState?.effectiveStatus === 'paused' || creator.billingState?.effectiveStatus === 'suspended' ? (
                            <div
                                className="rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                                style={{ borderColor: 'rgba(245,158,11,0.45)', background: 'rgba(245,158,11,0.1)', color: 'var(--fg)' }}
                            >
                                <span>
                                    Las nuevas suscripciones y compras de este perfil están pausadas temporalmente. Si ya compraste contenido o tienes una suscripción vigente, conservas tu acceso completo en Mi actividad.
                                </span>
                            </div>
                        ) : null}

                        {passCode && !creator.subscribedByMe ? (
                            <div
                                className="rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                                style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)' }}
                            >
                                <div className="flex items-center gap-2">
                                    <IconGift size={18} style={{ color: 'var(--accent)' }} />
                                    <div>
                                        <div className="font-bold">Tienes un acceso exclusivo de regalo ({passCode})</div>
                                        <div style={{ color: 'var(--fg-muted)' }}>
                                            Actívalo sin tarjeta para disfrutar sus publicaciones exclusivas.
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={redeemingPass}
                                    onClick={() => void handleRedeemVipPass(passCode)}
                                    className="h-8 rounded-full px-4 text-xs font-bold"
                                    style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                >
                                    {redeemingPass ? 'Activando...' : 'Activar acceso exclusivo'}
                                </button>
                            </div>
                        ) : null}

                        {promoOffer ? (
                            <div
                                className="rounded-2xl border px-3.5 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2"
                                style={{ borderColor: '#10B981', background: 'rgba(16,185,129,0.1)', color: '#10B981' }}
                            >
                                <span>
                                    Cupón activo <strong>?promo={promoOffer.code}</strong> · {promoOffer.discountPct}% de descuento ({promoOffer.sourceLabel})
                                    {promoOffer.remainingUses !== null && promoOffer.remainingUses !== undefined ? ` · Quedan ${promoOffer.remainingUses} cupos` : ''}
                                </span>
                                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-extrabold">-{promoOffer.discountPct}%</span>
                            </div>
                        ) : null}

                        {agendaIntegration && agendaIntegration.services.length > 0 ? (
                            <section
                                className="rounded-3xl border p-4 space-y-2.5"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <div>
                                        <h2 className="text-sm font-bold flex items-center gap-1.5">
                                            <IconCalendar size={16} style={{ color: 'var(--accent)' }} /> Reserva una sesión 1 a 1
                                        </h2>
                                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            Videollamada o asesoría directa con {agendaIntegration.displayName} con horarios reales.
                                        </p>
                                    </div>
                                    <a
                                        href={agendaIntegration.bookingUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="h-8 rounded-full px-3.5 text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Ver disponibilidad <IconExternalLink size={12} />
                                    </a>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {agendaIntegration.services.slice(0, 4).map((svc) => (
                                        <a
                                            key={svc.id}
                                            href={agendaIntegration.bookingUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="rounded-2xl bg-(--bg-subtle) p-3 flex items-center justify-between gap-2 hover:opacity-90 transition"
                                        >
                                            <div className="min-w-0">
                                                <div className="text-xs font-bold leading-snug line-clamp-2">{svc.name}</div>
                                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                    {svc.durationMinutes} min · {svc.isOnline ? 'Online' : 'Presencial'}
                                                </div>
                                            </div>
                                            <span className="text-xs font-extrabold shrink-0" style={{ color: 'var(--accent)' }}>
                                                {formatFansMoney(svc.price, (svc.currency as FansCurrencyCode) || currency)}
                                            </span>
                                        </a>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        {/* Profile Navigation Tabs */}
                        <div className="grid grid-cols-5 gap-1 rounded-2xl border p-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            {([
                                { id: 'posts', label: `Posts (${posts.length})` },
                                { id: 'collections', label: `Packs (${collections.length})` },
                                { id: 'tiers', label: `Planes (${tiers.length})` },
                                { id: 'tips', label: `Aportes (${tipMenu.length})` },
                                { id: 'custom', label: 'Pedidos' },
                            ] as const).map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => setActiveSection(t.id)}
                                    className="h-9 rounded-xl text-[11px] sm:text-xs font-bold transition truncate px-1"
                                    style={{
                                        background: activeSection === t.id ? 'var(--fans-ink)' : 'transparent',
                                        color: activeSection === t.id ? 'var(--fans-ink-contrast)' : 'var(--fg-muted)',
                                    }}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        {/* Section Content */}
                        {activeSection === 'posts' ? (
                            <div className="space-y-4">
                                {posts.length > 0 ? (
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                            {posts.length} publicacion{posts.length === 1 ? '' : 'es'}
                                        </span>
                                        <div className="inline-flex rounded-xl border p-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <button
                                                type="button"
                                                onClick={() => setPostsView('list')}
                                                className="h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                                style={{
                                                    background: postsView === 'list' ? 'var(--accent-subtle)' : 'transparent',
                                                    color: postsView === 'list' ? 'var(--accent)' : 'var(--fg-muted)',
                                                }}
                                            >
                                                <IconLayoutList size={13} /> Lista
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setPostsView('grid')}
                                                className="h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                                style={{
                                                    background: postsView === 'grid' ? 'var(--accent-subtle)' : 'transparent',
                                                    color: postsView === 'grid' ? 'var(--accent)' : 'var(--fg-muted)',
                                                }}
                                            >
                                                <IconLayoutGrid size={13} /> Cuadrícula
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                                {posts.length === 0 ? (
                                    <div className="rounded-3xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                        Aún no hay publicaciones visibles en este perfil.
                                    </div>
                                ) : postsView === 'grid' ? (
                                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                                        {posts.map((post) => {
                                            const media = post.media[0];
                                            const canSeeThumb = Boolean(post.isUnlocked || media?.isFreePreview);
                                            const thumb = canSeeThumb ? (media?.url || media?.previewUrl) : media?.previewUrl;
                                            const isVideo = post.postType === 'video' || media?.mediaType === 'video';
                                            return (
                                                <button
                                                    key={post.id}
                                                    type="button"
                                                    onClick={() => {
                                                        if (!post.isUnlocked && !media?.isFreePreview && post.visibility === 'ppv' && post.ppvPriceAmount > 0) {
                                                            if (!user) return openAuth('login');
                                                            setCheckoutTarget({
                                                                kind: 'ppv_post',
                                                                creator: post.creator,
                                                                postId: post.id,
                                                                amount: post.ppvPriceAmount,
                                                                currency: post.currency,
                                                                promoCode: promoOffer?.code ?? promoCode,
                                                                title: post.caption,
                                                            });
                                                            return;
                                                        }
                                                        setPreviewPost(post);
                                                    }}
                                                    className="relative aspect-square rounded-xl overflow-hidden border bg-slate-900 group text-left"
                                                    style={{ borderColor: 'var(--border)' }}
                                                >
                                                    {thumb ? (
                                                        <img
                                                            src={thumb}
                                                            alt={post.caption || 'Media'}
                                                            className={`h-full w-full object-cover transition group-hover:scale-105 ${!canSeeThumb ? 'blur-md scale-105 opacity-75' : ''}`}
                                                        />
                                                    ) : (
                                                        <div className="h-full w-full flex items-center justify-center p-2 text-[10px] text-white/75 line-clamp-3">
                                                            {post.caption}
                                                        </div>
                                                    )}
                                                    {isVideo ? (
                                                        <span className="absolute top-1.5 right-1.5 h-5 w-5 rounded-full bg-black/65 text-white flex items-center justify-center">
                                                            <IconMovie size={11} />
                                                        </span>
                                                    ) : null}
                                                    {media?.isFreePreview && !post.isUnlocked ? (
                                                        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[9px] font-bold text-white">
                                                            Adelanto 1/{post.media.length}
                                                        </span>
                                                    ) : !post.isUnlocked ? (
                                                        <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center text-white p-1 text-center">
                                                            <IconLock size={16} />
                                                            <span className="text-[10px] font-bold mt-0.5">
                                                                {post.visibility === 'ppv' ? formatFansMoney(post.ppvPriceAmount, post.currency) : 'Exclusivo'}
                                                            </span>
                                                        </div>
                                                    ) : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    posts.map((post) => (
                                        <FeedPostCard
                                            key={post.id}
                                            post={post}
                                            displayCurrency={currency}
                                            onOpenCheckout={(target) => {
                                                const activePromo = promoOffer?.code ?? promoCode;
                                                if (activePromo && (target.kind === 'subscription' || target.kind === 'ppv_post')) {
                                                    setCheckoutTarget({ ...target, promoCode: activePromo });
                                                } else {
                                                    setCheckoutTarget(target);
                                                }
                                            }}
                                            onMutated={() => void loadProfile()}
                                        />
                                    ))
                                )}
                            </div>
                        ) : null}

                        {activeSection === 'collections' ? (
                            <div className="space-y-3">
                                {collections.length === 0 ? (
                                    <div className="rounded-3xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                        Este creador aún no publica colecciones o packs temáticos.
                                    </div>
                                ) : collections.map((col) => (
                                    <div
                                        key={col.id}
                                        className="rounded-3xl border p-4 flex flex-col sm:flex-row gap-4 items-start sm:items-center"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        <div className="h-24 w-full sm:w-28 shrink-0 rounded-2xl overflow-hidden bg-slate-900 relative">
                                            {col.coverUrl ? (
                                                <img
                                                    src={col.coverUrl}
                                                    alt={col.title}
                                                    className={`h-full w-full object-cover ${!col.alreadyOwned ? 'blur-sm opacity-80' : ''}`}
                                                />
                                            ) : (
                                                <div className="h-full w-full flex items-center justify-center text-white/60">
                                                    <IconPackage size={24} />
                                                </div>
                                            )}
                                            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                                                {col.itemsCount} archivos
                                            </span>
                                        </div>
                                        <div className="flex-1 min-w-0 space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <h3 className="text-base font-bold">{col.title}</h3>
                                                {col.salesCount > 0 ? (
                                                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                                        {col.salesCount} vendido{col.salesCount === 1 ? '' : 's'}
                                                    </span>
                                                ) : null}
                                            </div>
                                            {col.description ? (
                                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>{col.description}</p>
                                            ) : null}
                                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                Acceso permanente en Mi actividad tras confirmar el pago directo.
                                            </div>
                                        </div>
                                        {col.alreadyOwned ? (
                                            <a
                                                href="/actividad"
                                                className="h-10 shrink-0 rounded-2xl px-4 text-xs font-bold inline-flex items-center gap-1 bg-emerald-600 text-white"
                                            >
                                                <IconCheck size={14} /> En Mi actividad
                                            </a>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!user) return openAuth('login');
                                                    setCheckoutTarget({
                                                        kind: 'collection',
                                                        creator,
                                                        collectionId: col.id,
                                                        title: col.title,
                                                        itemsCount: col.itemsCount,
                                                        amount: col.priceAmount,
                                                        currency: col.currency,
                                                        promoCode: promoOffer?.code ?? promoCode,
                                                        returnPath: `/creador/${creator.handle}`,
                                                    });
                                                }}
                                                className="h-10 shrink-0 rounded-2xl px-4 text-xs font-bold"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                Desbloquear pack · {formatApproximateCurrency(col.priceAmount, col.currency, currency)}
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        {activeSection === 'tiers' ? (
                            <div className="space-y-3">
                                {tiers.map((tier) => (
                                    <div
                                        key={tier.id}
                                        className="rounded-3xl border p-4 space-y-3"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="text-base font-bold">{tier.name}</h3>
                                                    {tier.trialDays && tier.trialDays > 0 ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-500">
                                                            {tier.trialDays} días prueba gratis
                                                        </span>
                                                    ) : null}
                                                    {tier.billingPeriodDays >= 90 ? (
                                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}>
                                                            Paquete {Math.round(tier.billingPeriodDays / 30)} meses
                                                        </span>
                                                    ) : null}
                                                </div>
                                                {tier.description ? <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>{tier.description}</p> : null}
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className="text-lg font-extrabold" style={{ color: 'var(--accent)' }}>
                                                    {formatApproximateCurrency(tier.priceAmount, tier.currency, currency)}
                                                </div>
                                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>cada {tier.billingPeriodDays} días · Acceso directo</div>
                                            </div>
                                        </div>
                                        {tier.perksJson?.length ? (
                                            <ul className="space-y-1 text-xs">
                                                {tier.perksJson.map((perk) => (
                                                    <li key={perk} className="flex items-center gap-1.5">
                                                        <IconCheck size={14} style={{ color: 'var(--accent)' }} /> {perk}
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!user) return openAuth('login');
                                                setCheckoutTarget({
                                                    kind: 'subscription',
                                                    creator,
                                                    tierId: tier.id,
                                                    tierName: tier.name,
                                                    amount: tier.priceAmount,
                                                    currency: tier.currency,
                                                    promoCode: promoOffer?.code ?? promoCode,
                                                });
                                            }}
                                            className="w-full h-10 rounded-2xl text-xs font-bold transition"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {creator.subscribedByMe ? 'Renovar o cambiar plan' : `Suscribirme por ${formatApproximateCurrency(tier.priceAmount, tier.currency, currency)}`}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        {activeSection === 'tips' ? (
                            <div className="space-y-2.5">
                                {tipMenu.length === 0 ? (
                                    <div className="rounded-3xl border p-6 text-center text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                                        Este creador aún no configura opciones de propina.
                                    </div>
                                ) : tipMenu.map((item) => (
                                    <div
                                        key={item.id}
                                        className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        <div>
                                            <div className="text-sm font-bold flex items-center gap-1.5">
                                                <IconSparkles size={15} style={{ color: 'var(--accent)' }} /> {item.title}
                                            </div>
                                            {item.description ? <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>{item.description}</p> : null}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!user) return openAuth('login');
                                                setCheckoutTarget({
                                                    kind: 'tip',
                                                    creator,
                                                    amount: item.priceAmount,
                                                    currency: item.currency,
                                                    tipMenuItemId: item.id,
                                                    title: item.title,
                                                });
                                            }}
                                            className="h-9 shrink-0 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            <IconCoin size={14} /> {formatApproximateCurrency(item.priceAmount, item.currency, currency)}
                                        </button>
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        {activeSection === 'custom' ? (
                            <form
                                onSubmit={handleCustomRequest}
                                className="rounded-3xl border p-4 space-y-3"
                                style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            >
                                <div className="flex items-center gap-2 font-bold text-sm">
                                    <IconUsers size={17} style={{ color: 'var(--accent)' }} /> Pedir contenido personalizado
                                </div>
                                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    Pago directo al creador por Mercado Pago o Dólar Digital (USDC).
                                </p>
                                <textarea
                                    required
                                    rows={3}
                                    value={customPrompt}
                                    onChange={(e) => setCustomPrompt(e.target.value)}
                                    placeholder="Describe el saludo, rutina o set personalizado que te gustaría..."
                                    className="w-full rounded-2xl border p-3 text-xs outline-none"
                                    style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                />
                                <div className="flex items-center gap-2">
                                    <input
                                        type="number"
                                        min={1}
                                        value={customOffer}
                                        onChange={(e) => setCustomOffer(e.target.value)}
                                        className="w-36 h-10 rounded-xl border px-3 text-xs font-semibold outline-none"
                                        style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                    />
                                    <span className="text-xs font-bold">{creator.currency}</span>
                                    <button
                                        type="submit"
                                        className="flex-1 h-10 rounded-xl text-xs font-bold"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Enviar oferta protegida
                                    </button>
                                </div>
                            </form>
                        ) : null}
                    </>
                )}
            </div>

            {reportModalOpen && creator ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
                    <form
                        onSubmit={handleSubmitReport}
                        className="w-full max-w-md rounded-3xl border p-5 space-y-3"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <h3 className="text-base font-bold">Reportar perfil @{creator.handle}</h3>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Si detectas IA oculta, suplantación de identidad o engaño comercial, nuestro equipo puede revisar y suspender cuentas.
                        </p>
                        <select
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            className="w-full h-10 rounded-xl border px-3 text-xs outline-none"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        >
                            <option value="undisclosed_ai">Perfil IA oculto / afirma ser real</option>
                            <option value="impersonation">Suplantación de identidad (deepfake sin contrato)</option>
                            <option value="fraud_catfishing">Engaño económico / catfishing</option>
                            <option value="non_consensual">Falta de consentimiento / colaboración</option>
                        </select>
                        <textarea
                            rows={3}
                            value={reportDetails}
                            onChange={(e) => setReportDetails(e.target.value)}
                            placeholder="Detalla lo ocurrido..."
                            className="w-full rounded-xl border p-3 text-xs outline-none"
                            style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                        />
                        <div className="flex gap-2 justify-end">
                            <button type="button" onClick={() => setReportModalOpen(false)} className="h-9 rounded-xl px-4 text-xs border" style={{ borderColor: 'var(--border)' }}>
                                Cancelar
                            </button>
                            <button type="submit" className="h-9 rounded-xl px-4 text-xs font-bold bg-rose-600 text-white">
                                Enviar reporte
                            </button>
                        </div>
                    </form>
                </div>
            ) : null}

            {previewPost ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
                    <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto no-scrollbar rounded-3xl">
                        <button
                            type="button"
                            onClick={() => setPreviewPost(null)}
                            aria-label="Cerrar vista rápida"
                            className="absolute top-3 right-3 z-20 h-9 w-9 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black/85"
                        >
                            <IconX size={18} />
                        </button>
                        <FeedPostCard
                            post={posts.find((p) => p.id === previewPost.id) ?? previewPost}
                            displayCurrency={currency}
                            onOpenCheckout={(target) => {
                                setPreviewPost(null);
                                const activePromo = promoOffer?.code ?? promoCode;
                                if (activePromo && (target.kind === 'subscription' || target.kind === 'ppv_post')) {
                                    setCheckoutTarget({ ...target, promoCode: activePromo });
                                } else {
                                    setCheckoutTarget(target);
                                }
                            }}
                            onMutated={() => void loadProfile()}
                        />
                    </div>
                </div>
            ) : null}

            <CheckoutBottomSheet
                target={checkoutTarget}
                paymentOptions={paymentOptions}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg, upsell) => {
                    setCheckoutTarget(null);
                    setCustomPrompt('');
                    setToast(msg);
                    if (upsell) setUpsellOffer(upsell);
                    void loadProfile();
                }}
            />
            <AgeGate18Modal
                open={ageGateOpen}
                onConfirm={() => {
                    setConfirmedAge18();
                    setAgeGateOpen(false);
                }}
                onCancel={() => {
                    setAgeGateOpen(false);
                    router.push('/');
                }}
            />
        </FansShell>
    );
}

export default function CreatorProfilePage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando perfil…</div>}>
            <CreatorProfileContent />
        </Suspense>
    );
}

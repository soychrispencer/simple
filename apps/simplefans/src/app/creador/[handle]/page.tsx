'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconBan,
    IconCalendar,
    IconCalendarEvent,
    IconCheck,
    IconCoin,
    IconDots,
    IconExternalLink,
    IconEye,
    IconFlag,
    IconGift,
    IconLayoutGrid,
    IconLayoutList,
    IconLock,
    IconMessageCircle,
    IconPackage,
    IconPlayerPlayFilled,
    IconSparkles,
    IconStack2,
    IconTrendingUp,
    IconUsers,
    IconWorld,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    convertFansAmount,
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
import { AiDisclosureBanner, CreatorTrustMarks } from '@/components/creator-badge';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, CreatorProfileSkeleton } from '@/components/fans-ui';
import { FeedPostCard } from '@/components/feed-post-card';
import { SocialPlatformIcon, detectLinkPlatform } from '@/components/social-platform-icon';

/** 3190 → "3,2 mil": cifras cortas que caben en una línea en el celular. */
function formatCompactCount(value: number): string {
    return new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function CreatorProfileContent() {
    const params = useParams<{ handle: string }>();
    const searchParams = useSearchParams();
    const router = useRouter();
    const { user, openAuth } = useAuth();

    const handle = params.handle;
    const promoCode = searchParams.get('promo') ?? undefined;
    const passCode = searchParams.get('pass')?.trim().toUpperCase() || undefined;
    const asFanPreview = searchParams.get('asFan') === '1';
    const verParam = searchParams.get('ver');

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
    const [reportReason, setReportReason] = useState('minor_safety');
    const [reportDetails, setReportDetails] = useState('');

    // ?ver=planes (desde el contenido bloqueado): abre la pestaña de planes y la lleva a la vista.
    useEffect(() => {
        if (verParam !== 'planes' || loading) return;
        setActiveSection('tiers');
        requestAnimationFrame(() => {
            document.querySelector('[role="tablist"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }, [verParam, loading]);
    const initialViewSetRef = useRef(false);
    const loadProfile = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams();
        if (promoCode) params.set('promo', promoCode);
        if (asFanPreview) params.set('asFan', '1');
        const query = params.toString() ? `?${params.toString()}` : '';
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
            // Vista inicial (solo la primera carga): cuadrícula si el tema lo pide o si el perfil es muy visual.
            if (!initialViewSetRef.current) {
                initialViewSetRef.current = true;
                const visualPosts = (res.posts ?? []).filter((p) => p.media.length > 0).length;
                if (res.creator.linkInBioTheme?.layoutStyle === 'cards' || visualPosts >= 6) {
                    setPostsView('grid');
                }
            }
            if (res.creator.contentLane === 'adult_verified' && !hasConfirmedAge18()) {
                setAgeGateOpen(true);
            }
        }
        setLoading(false);
    }, [handle, promoCode, asFanPreview]);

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
    // Barra fija de suscripción en móvil: aparece cuando el botón principal sale de pantalla.
    const heroCtaRef = useRef<HTMLButtonElement | null>(null);
    const [heroCtaHidden, setHeroCtaHidden] = useState(false);
    useEffect(() => {
        const node = heroCtaRef.current;
        if (!node || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            ([entry]) => setHeroCtaHidden(!entry.isIntersecting && entry.boundingClientRect.top < 0),
            { threshold: 0 },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [creator?.id, loading, tiers.length]);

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
    // Precio "desde" en el botón principal: el fan sabe cuánto cuesta antes de tocar.
    const cheapestTier = tiers.length > 0
        ? tiers.reduce((min, t) => (
            convertFansAmount(t.priceAmount, t.currency, 'USD') < convertFansAmount(min.priceAmount, min.currency, 'USD') ? t : min
        ), tiers[0])
        : null;
    const ctaPriceLabel = cheapestTier
        ? `${tiers.length > 1 ? 'desde ' : ''}${formatFansMoney(convertFansAmount(cheapestTier.priceAmount, cheapestTier.currency, currency), currency)}/mes`
        : null;
    const handleSubscribeCta = () => {
        if (!creator) return;
        if (tiers.length !== 1) {
            setActiveSection('tiers');
            return;
        }
        if (!user) {
            openAuth('login');
            return;
        }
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
    };
    const themedStyle = themeAccent
        ? ({
            '--accent': themeAccent,
            '--accent-contrast': '#ffffff',
        } as React.CSSProperties)
        : undefined;

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className={`mx-auto max-w-2xl space-y-4 px-3 py-4 sm:px-0 ${themedStyle ? 'accent-scope' : ''}`} style={themedStyle}>
                {asFanPreview ? (
                    <div className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-1.5" style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                        <IconEye size={15} /> Vista previa: así ve tu página un visitante sin suscripción.
                    </div>
                ) : null}
                {toast ? (
                    <div
                        className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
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
                    <CreatorProfileSkeleton />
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
                                        {creator.isOwner ? (
                                            // Quien ve su propio perfil no puede seguirse ni suscribirse a sí mismo.
                                            <Link
                                                href="/studio?tab=page"
                                                className="h-10 rounded-full px-4 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                Editar mi página
                                            </Link>
                                        ) : null}
                                        {tiers.length > 0 && !creator.subscribedByMe && !creator.isOwner ? (
                                            <button
                                                type="button"
                                                onClick={handleSubscribeCta}
                                                className="hidden sm:inline-flex h-10 rounded-full px-4 text-xs font-bold items-center gap-1.5 shadow-sm whitespace-nowrap"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                {customCtaLabel}
                                                {ctaPriceLabel ? <span className="font-semibold opacity-85">· {ctaPriceLabel}</span> : null}
                                            </button>
                                        ) : null}
                                        {creator.isOwner ? null : (<>
                                        <button
                                            type="button"
                                            onClick={handleFollow}
                                            className="h-10 rounded-full px-3.5 text-xs font-semibold border transition"
                                            style={{
                                                borderColor: 'var(--border)',
                                                background: 'transparent',
                                                color: creator.followingByMe ? 'var(--fg-muted)' : 'var(--fg)',
                                            }}
                                        >
                                            {creator.followingByMe ? 'Siguiendo' : 'Seguir'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleOpenDm}
                                            className="h-10 w-10 rounded-full border inline-flex items-center justify-center"
                                            style={{ borderColor: 'var(--border)' }}
                                            aria-label="Enviar mensaje"
                                            title="Mensaje"
                                        >
                                            <IconMessageCircle size={17} />
                                        </button>
                                        </>)}
                                        <div className="relative">
                                            <button
                                                type="button"
                                                onClick={() => setOverflowMenuOpen((o) => !o)}
                                                className="h-10 w-10 rounded-full border flex items-center justify-center transition hover:bg-(--bg-subtle)"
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
                                        <CreatorTrustMarks
                                            creatorKind={creator.creatorKind}
                                            verificationStatus={creator.verificationStatus}
                                            lane={creator.contentLane}
                                        />
                                    </div>
                                    <div className={`text-xs font-medium flex flex-wrap items-center gap-1.5 ${themeLayout === 'minimal' ? 'justify-center' : ''}`} style={{ color: 'var(--fg-muted)' }}>
                                        <span>@{creator.handle}</span>
                                        <span aria-hidden>·</span>
                                        <span><strong style={{ color: 'var(--fg)' }}>{formatCompactCount(creator.followersCount)}</strong> seguidores</span>
                                        {creator.subscribersCount > 0 ? (
                                            <>
                                                <span aria-hidden>·</span>
                                                <span><strong style={{ color: 'var(--fg)' }}>{formatCompactCount(creator.subscribersCount)}</strong> suscriptores</span>
                                            </>
                                        ) : null}
                                        {creator.customDomain ? (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2 py-0.5 text-[10px] font-bold" style={{ color: 'var(--accent-ink)' }}>
                                                <IconWorld size={11} /> {creator.customDomain} {creator.customDomainVerified ? '✓' : ''}
                                            </span>
                                        ) : null}
                                    </div>
                                    {(creator.activity?.newSubscribersLast7d ?? 0) >= 2 || (creator.activity?.postsLast30d ?? 0) >= 3 ? (
                                        <div className={`flex flex-wrap items-center gap-1.5 text-[11px] font-semibold ${themeLayout === 'minimal' ? 'justify-center' : ''}`}>
                                            {(creator.activity?.newSubscribersLast7d ?? 0) >= 2 ? (
                                                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                                    <IconTrendingUp size={12} /> {creator.activity!.newSubscribersLast7d} se unieron esta semana
                                                </span>
                                            ) : null}
                                            {(creator.activity?.postsLast30d ?? 0) >= 3 ? (
                                                <span className="inline-flex items-center gap-1 rounded-full border border-(--border) px-2.5 py-0.5" style={{ color: 'var(--fg-muted)' }}>
                                                    <IconCalendarEvent size={12} /> {creator.activity!.postsLast30d} publicaciones este mes
                                                </span>
                                            ) : null}
                                        </div>
                                    ) : null}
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
                                                                    style={{ color: 'var(--accent-ink)' }}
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
                                                                <IconExternalLink size={12} style={{ color: 'var(--accent-ink)' }} />
                                                                <span>{lnk.label}</span>
                                                            </a>
                                                        ))}
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })() : null}

                                    {tiers.length > 0 && !creator.subscribedByMe ? (
                                        <button
                                            ref={heroCtaRef}
                                            type="button"
                                            onClick={handleSubscribeCta}
                                            className="sm:hidden mt-1 h-11 w-full rounded-full px-4 text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            {customCtaLabel}
                                            {ctaPriceLabel ? <span className="font-semibold opacity-85">· {ctaPriceLabel}</span> : null}
                                        </button>
                                    ) : null}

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
                                    <IconGift size={18} style={{ color: 'var(--accent-ink)' }} />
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
                                            <IconCalendar size={16} style={{ color: 'var(--accent-ink)' }} /> Reserva una sesión 1 a 1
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
                                            <span className="text-xs font-extrabold shrink-0" style={{ color: 'var(--accent-ink)' }}>
                                                {formatFansMoney(svc.price, (svc.currency as FansCurrencyCode) || currency)}
                                            </span>
                                        </a>
                                    ))}
                                </div>
                            </section>
                        ) : null}

                        {/* Profile Navigation Tabs */}
                        <div
                            className="scroll-mt-20 flex gap-1 overflow-x-auto rounded-2xl border p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                            role="tablist"
                        >
                            {([
                                { id: 'posts', label: 'Posts', count: posts.length, alwaysShow: true },
                                { id: 'collections', label: 'Packs', count: collections.length, alwaysShow: false },
                                { id: 'tiers', label: 'Planes', count: tiers.length, alwaysShow: true },
                                { id: 'tips', label: 'Aportes', count: tipMenu.length, alwaysShow: false },
                                { id: 'custom', label: 'Pedidos', count: 0, alwaysShow: true },
                            ] as const)
                                // Las secciones vacías no se muestran, salvo la que está abierta.
                                .filter((t) => t.alwaysShow || t.count > 0 || activeSection === t.id)
                                .map((t) => (
                                    <button
                                        key={t.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={activeSection === t.id}
                                        onClick={() => setActiveSection(t.id)}
                                        className="h-9 flex-1 shrink-0 whitespace-nowrap rounded-xl px-3 text-xs font-bold transition inline-flex items-center justify-center gap-1.5"
                                        style={{
                                            background: activeSection === t.id ? 'var(--fans-ink)' : 'transparent',
                                            color: activeSection === t.id ? 'var(--fans-ink-contrast)' : 'var(--fg-muted)',
                                        }}
                                    >
                                        {t.label}
                                        {t.count > 0 ? (
                                            <span className="text-[10px] font-semibold opacity-70 tabular-nums">{t.count}</span>
                                        ) : null}
                                    </button>
                                ))}
                        </div>

                        {/* Section Content */}
                        <div key={activeSection} className="fans-fade-in space-y-4">
                        {activeSection === 'posts' ? (
                            <div className="space-y-4">
                                {posts.length > 0 ? (
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                                            {posts.length} {posts.length === 1 ? 'publicación' : 'publicaciones'}
                                        </span>
                                        <div className="inline-flex rounded-xl border p-0.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                            <button
                                                type="button"
                                                onClick={() => setPostsView('list')}
                                                className="h-7 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                                                style={{
                                                    background: postsView === 'list' ? 'var(--accent-subtle)' : 'transparent',
                                                    color: postsView === 'list' ? 'var(--accent-ink)' : 'var(--fg-muted)',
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
                                                    color: postsView === 'grid' ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                                }}
                                            >
                                                <IconLayoutGrid size={13} /> Cuadrícula
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                                {posts.length === 0 ? (
                                    <div className="rounded-3xl border p-8 text-center space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <div className="mx-auto h-12 w-12 rounded-full flex items-center justify-center" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
                                            <IconSparkles size={22} />
                                        </div>
                                        <p className="text-sm font-bold">{creator.displayName} está preparando su primer contenido</p>
                                        <p className="text-xs max-w-xs mx-auto" style={{ color: 'var(--fg-muted)' }}>
                                            {creator.followingByMe
                                                ? 'Te avisaremos apenas publique.'
                                                : 'Síguelo para recibir un aviso cuando publique lo próximo.'}
                                        </p>
                                        {!creator.followingByMe && !creator.isOwner ? (
                                            <button
                                                type="button"
                                                onClick={handleFollow}
                                                className="mt-1 h-9 rounded-full px-4 text-xs font-bold"
                                                style={{ background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                            >
                                                Seguir gratis
                                            </button>
                                        ) : null}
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
                                                        <span className="absolute top-1.5 right-1.5 z-10 inline-flex h-5 items-center gap-0.5 rounded-full bg-black/65 px-1.5 text-[9px] font-bold text-white">
                                                            <IconPlayerPlayFilled size={9} />
                                                            {media?.durationSeconds
                                                                ? `${Math.floor(media.durationSeconds / 60)}:${String(Math.round(media.durationSeconds % 60)).padStart(2, '0')}`
                                                                : null}
                                                        </span>
                                                    ) : post.media.length > 1 ? (
                                                        <span className="absolute top-1.5 right-1.5 z-10 inline-flex h-5 items-center gap-0.5 rounded-full bg-black/65 px-1.5 text-[9px] font-bold text-white">
                                                            <IconStack2 size={10} /> {post.media.length}
                                                        </span>
                                                    ) : null}
                                                    {media?.isFreePreview && !post.isUnlocked ? (
                                                        <span className="absolute bottom-1.5 left-1.5 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[9px] font-bold text-white">
                                                            Adelanto 1/{post.media.length}
                                                        </span>
                                                    ) : !post.isUnlocked ? (
                                                        <div className="absolute inset-0 bg-black/35 flex flex-col items-center justify-center text-white p-1 text-center">
                                                            <span className="h-8 w-8 rounded-full bg-white/15 border border-white/25 flex items-center justify-center backdrop-blur-sm">
                                                                <IconLock size={15} />
                                                            </span>
                                                            <span className="mt-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold">
                                                                {post.visibility === 'ppv' ? formatApproximateCurrency(post.ppvPriceAmount, post.currency, currency) : 'Suscriptores'}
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
                                    <div className="rounded-3xl border p-8 text-center space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <IconPackage size={22} className="mx-auto" style={{ color: 'var(--accent-ink)' }} />
                                        <p className="text-sm font-bold">Todavía no hay packs</p>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Los packs son colecciones que se compran una vez y quedan para siempre.</p>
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
                                                    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}>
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

                        {activeSection === 'tiers' ? (() => {
                            // Plan destacado: el del medio por precio (o el más caro si hay dos).
                            const sortedTiers = [...tiers].sort((a, b) => convertFansAmount(a.priceAmount, a.currency, 'USD') - convertFansAmount(b.priceAmount, b.currency, 'USD'));
                            const recommendedId = sortedTiers.length >= 2 ? sortedTiers[Math.floor(sortedTiers.length / 2)].id : null;
                            // Mensual de referencia para calcular el ahorro de los paquetes largos.
                            const monthlyBase = sortedTiers.find((t) => t.billingPeriodDays <= 31) ?? null;
                            const toDisplay = (amount: number, cur: FansCurrencyCode) => convertFansAmount(amount, cur, currency);
                            if (tiers.length === 0) {
                                return (
                                    <div className="rounded-3xl border p-8 text-center space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <IconSparkles size={22} className="mx-auto" style={{ color: 'var(--accent-ink)' }} />
                                        <p className="text-sm font-bold">Aún no hay planes de suscripción</p>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Síguelo gratis para enterarte cuando abra su club.</p>
                                    </div>
                                );
                            }
                            return (
                                <div className={`grid gap-3 ${tiers.length >= 2 ? 'sm:grid-cols-2' : ''}`}>
                                    {sortedTiers.map((tier) => {
                                        const isRecommended = tier.id === recommendedId;
                                        const months = Math.max(1, Math.round(tier.billingPeriodDays / 30));
                                        const perMonth = toDisplay(tier.priceAmount, tier.currency) / months;
                                        const savingsPct = monthlyBase && months > 1
                                            ? Math.round((1 - perMonth / toDisplay(monthlyBase.priceAmount, monthlyBase.currency)) * 100)
                                            : 0;
                                        return (
                                            <div
                                                key={tier.id}
                                                className={`relative rounded-3xl p-4 flex flex-col gap-3 transition ${isRecommended ? 'border-2 shadow-lg' : 'border'}`}
                                                style={{
                                                    borderColor: isRecommended ? 'var(--accent)' : 'var(--border)',
                                                    background: 'var(--surface)',
                                                }}
                                            >
                                                {isRecommended ? (
                                                    <span
                                                        className="absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide shadow"
                                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                                    >
                                                        Recomendado
                                                    </span>
                                                ) : null}
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <h3 className="text-base font-bold">{tier.name}</h3>
                                                        {tier.trialDays && tier.trialDays > 0 ? (
                                                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/15 text-emerald-500">
                                                                {tier.trialDays} días gratis
                                                            </span>
                                                        ) : null}
                                                        {savingsPct >= 5 ? (
                                                            <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-500">
                                                                Ahorras {savingsPct}%
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    <div className="flex items-baseline gap-1">
                                                        <span className="text-2xl font-extrabold tracking-tight" style={{ color: 'var(--fg)' }}>
                                                            {formatApproximateCurrency(tier.priceAmount, tier.currency, currency)}
                                                        </span>
                                                        <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                                            {months === 1 ? '/mes' : `/ ${months} meses`}
                                                        </span>
                                                    </div>
                                                    {months > 1 ? (
                                                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                                            Equivale a {formatFansMoney(perMonth, currency)}/mes
                                                        </div>
                                                    ) : null}
                                                    {tier.description ? <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>{tier.description}</p> : null}
                                                </div>
                                                {tier.perksJson?.length ? (
                                                    <ul className="space-y-1.5 text-xs flex-1">
                                                        {tier.perksJson.map((perk) => (
                                                            <li key={perk} className="flex items-start gap-1.5">
                                                                <IconCheck size={14} className="shrink-0 mt-px" style={{ color: 'var(--accent-ink)' }} /> {perk}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                ) : <div className="flex-1" />}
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
                                                    className="w-full h-11 rounded-2xl text-sm font-bold transition hover:opacity-90 active:scale-[0.98]"
                                                    style={isRecommended
                                                        ? { background: 'var(--accent)', color: 'var(--accent-contrast)' }
                                                        : { background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                                                >
                                                    {creator.subscribedByMe
                                                        ? 'Renovar o cambiar plan'
                                                        : tier.trialDays && tier.trialDays > 0
                                                            ? `Probar ${tier.trialDays} días gratis`
                                                            : 'Suscribirme'}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })() : null}

                        {activeSection === 'tips' ? (
                            <div className="space-y-2.5">
                                {tipMenu.length === 0 ? (
                                    <div className="rounded-3xl border p-8 text-center space-y-1" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                        <IconCoin size={22} className="mx-auto" style={{ color: 'var(--accent-ink)' }} />
                                        <p className="text-sm font-bold">Sin aportes configurados por ahora</p>
                                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Puedes apoyarlo con una suscripción o pidiéndole contenido a medida.</p>
                                    </div>
                                ) : tipMenu.map((item) => (
                                    <div
                                        key={item.id}
                                        className="rounded-2xl border p-3.5 flex items-center justify-between gap-3"
                                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                                    >
                                        <div>
                                            <div className="text-sm font-bold flex items-center gap-1.5">
                                                <IconSparkles size={15} style={{ color: 'var(--accent-ink)' }} /> {item.title}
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
                                    <IconUsers size={17} style={{ color: 'var(--accent-ink)' }} /> Pedir contenido personalizado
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
                        </div>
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
                            <option value="minor_safety">Posible menor de edad</option>
                            <option value="non_consensual">Contenido sin consentimiento de quien aparece</option>
                            <option value="impersonation">Suplantación de identidad (deepfake sin contrato)</option>
                            <option value="undisclosed_ai">Perfil IA oculto / afirma ser real</option>
                            <option value="fraud_catfishing">Engaño económico / catfishing</option>
                            <option value="copyright">Contenido robado / derechos de autor</option>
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

            {creator && tiers.length > 0 && !creator.subscribedByMe && !creator.isOwner ? (
                <div
                    className={`md:hidden fixed inset-x-0 bottom-16 z-30 px-3 pb-2 transition-all duration-300 ${heroCtaHidden && !checkoutTarget ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'}`}
                    style={themedStyle}
                    aria-hidden={!heroCtaHidden}
                >
                    <div
                        className="flex items-center gap-2.5 rounded-2xl border p-2 pl-2.5 shadow-2xl backdrop-blur-md"
                        style={{ borderColor: 'var(--border)', background: 'color-mix(in srgb, var(--surface) 92%, transparent)' }}
                    >
                        <CreatorAvatar src={creator.avatarUrl} name={creator.displayName} size="sm" isAi={creator.isAiProfile} />
                        <div className="min-w-0 flex-1 leading-tight">
                            <div className="text-xs font-bold truncate">{creator.displayName}</div>
                            {ctaPriceLabel ? (
                                <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{ctaPriceLabel}</div>
                            ) : null}
                        </div>
                        <button
                            type="button"
                            tabIndex={heroCtaHidden ? 0 : -1}
                            onClick={handleSubscribeCta}
                            className="h-10 shrink-0 rounded-xl px-4 text-xs font-bold shadow-sm active:scale-95 transition"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            {customCtaLabel}
                        </button>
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

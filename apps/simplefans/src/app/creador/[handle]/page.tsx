'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
    IconBan,
    IconCheck,
    IconExternalLink,
    IconFlag,
    IconLayoutGrid,
    IconLayoutList,
    IconLock,
    IconMessageCircle,
    IconPlayerPlayFilled,
    IconPlus,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    convertFansAmount,
    formatFansMoney,
    useFansDisplayCurrency,
    type FansAgendaIntegration,
    type FansCollectionSummary,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansFeedPost,
    type FansLiveRoom,
    type FansPaymentOption,
    type FansTier,
    type FansTipMenuItem,
    type FansUpsellTier,
} from '@/lib/fans-api';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { AiDisclosureBanner, CreatorTrustMarks } from '@/components/creator-badge';
import { operatorSiteAccentContrastCssValue } from '@simple/utils';
import { PanelButton, PanelScrollModal, PanelScrollShell } from '@simple/ui/panel';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction, SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, CreatorProfileSkeleton, CurrencySelect } from '@/components/fans-ui';
import { FeedPostCard } from '@/components/feed-post-card';
import { SocialPlatformIcon, detectLinkPlatform } from '@/components/social-platform-icon';

/** 3190 "3,2 mil": cifras cortas que caben en una línea en el celular. */
function formatCompactCount(value: number): string {
    return new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

const priceIn = (amount: number, from: FansCurrencyCode, to: FansCurrencyCode) => formatFansMoney(convertFansAmount(amount, from, to), to);

/** Publicación en la cuadrícula: borrosa si aún no la puede ver, con su precio. */
function PostTile({ post, currency, onOpen }: { post: FansFeedPost; currency: FansCurrencyCode; onOpen: () => void }) {
    const media = post.media[0];
    const visible = Boolean(post.isUnlocked || media?.isFreePreview);
    const src = visible ? media?.url || media?.previewUrl : media?.previewUrl;
    const isVideo = post.postType === 'video' || media?.mediaType === 'video';
    return (
        <button type="button" onClick={onOpen} aria-label={post.caption || 'Ver publicación'} className="relative aspect-[4/5] overflow-hidden rounded-[1.75rem] bg-(--bg-muted) text-left">
            {src
                ? <img src={src} alt="" loading="lazy" className={`size-full object-cover ${visible ? '' : 'scale-110 blur-md'}`} />
                : <span className="line-clamp-6 block p-4 font-semibold">{post.caption}</span>}
            <span className="simple-listing__chips top-3! left-3! max-w-none!">
                {!visible ? <span className="inline-flex items-center gap-1.5"><IconLock size={14} aria-hidden /> {post.visibility === 'ppv' ? priceIn(post.ppvPriceAmount, post.currency, currency) : 'Suscriptores'}</span>
                    : isVideo ? <span><IconPlayerPlayFilled size={16} aria-label="Video" /></span>
                    : post.media.length > 1 ? <span>{post.media.length} fotos</span> : null}
            </span>
        </button>
    );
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
    const [liveRoom, setLiveRoom] = useState<FansLiveRoom | null>(null);
    const sectionsRef = useRef<HTMLDivElement | null>(null);
    const [previewPost, setPreviewPost] = useState<FansFeedPost | null>(null);
    const [ageGateOpen, setAgeGateOpen] = useState(false);
    const [customPrompt, setCustomPrompt] = useState('');
    const [customOffer, setCustomOffer] = useState('15000');
    const [toast, setToast] = useState<string | null>(null);
    const [upsellOffer, setUpsellOffer] = useState<FansUpsellTier | null>(null);
    const [reportModalOpen, setReportModalOpen] = useState(false);
    const [reportReason, setReportReason] = useState('minor_safety');
    const [reportDetails, setReportDetails] = useState('');

    // ?ver=planes (desde el contenido bloqueado): abre la pestaña de planes y la lleva a la vista.
    useEffect(() => {
        if (verParam !== 'planes' || loading) return;
        setActiveSection('tiers');
        requestAnimationFrame(() => sectionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }, [verParam, loading]);
    useEffect(() => {
        void fansFetch<{ rooms?: FansLiveRoom[] }>('/api/fans/live').then((res) => {
            if (res.ok) setLiveRoom((res.rooms ?? []).find((room) => room.hostHandle === handle || room.coHostHandle === handle) ?? null);
        });
    }, [handle]);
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
            setToast('Gracias. Vamos a revisar este perfil.');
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
            setToast(`Bloqueaste a @${creator.handle}. Puedes desbloquearlo en Configuración.`);
            setTimeout(() => router.push('/explorar'), 1200);
        } else {
            setToast(res.error || 'No se pudo bloquear este perfil.');
        }
    }

    const themeAccent = creator?.linkInBioTheme?.accentColor?.trim() || undefined;
    const customCtaLabel = creator?.linkInBioTheme?.ctaLabel?.trim() || 'Suscribirme';
    // Precio "desde" en el botón principal: el fan sabe cuánto cuesta antes de tocar.
    const sortedTiers = [...tiers].sort((a, b) => convertFansAmount(a.priceAmount, a.currency, 'USD') - convertFansAmount(b.priceAmount, b.currency, 'USD'));
    const ctaPriceLabel = sortedTiers.length > 0
        ? `${tiers.length > 1 ? 'Desde ' : ''}${priceIn(sortedTiers[0].priceAmount, sortedTiers[0].currency, currency)} al mes`
        : null;
    const handleSubscribeCta = () => {
        if (!creator) return;
        if (tiers.length !== 1) {
            setActiveSection('tiers');
            requestAnimationFrame(() => sectionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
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
    // El color que eligió el creador reemplaza al de la app en los destacados de su página.
    const themedStyle = themeAccent
        ? ({ '--app-color': themeAccent, '--app-color-contrast': operatorSiteAccentContrastCssValue(themeAccent) } as React.CSSProperties)
        : undefined;
    const canSubscribe = Boolean(creator && tiers.length > 0 && !creator.subscribedByMe && !creator.isOwner);
    const trialDays = Math.max(0, ...tiers.map((tier) => tier.trialDays ?? 0));
    const activePromo = promoOffer?.code ?? promoCode;
    const openCheckout = (target: CheckoutTarget) => {
        setPreviewPost(null);
        setCheckoutTarget(activePromo && (target.kind === 'subscription' || target.kind === 'ppv_post') ? { ...target, promoCode: activePromo } : target);
    };
    const subscribeAction = canSubscribe ? (
        <SimpleAction onClick={handleSubscribeCta} detail={ctaPriceLabel ?? undefined}>{customCtaLabel}</SimpleAction>
    ) : null;
    const heroPhotos = [creator?.avatarUrl, creator?.coverUrl].filter((src): src is string => Boolean(src));
    const links = creator?.linkInBioTheme?.externalLinks ?? [];
    const videosCount = posts.filter((post) => post.postType === 'video' || post.postType === 'reel' || post.media.some((item) => item.mediaType === 'video')).length;
    const facts = [
        { label: posts.length === 1 ? 'publicación' : 'publicaciones', value: posts.length },
        { label: videosCount === 1 ? 'video' : 'videos', value: videosCount },
        creator && creator.subscribersCount > 0
            ? { label: creator.subscribersCount === 1 ? 'suscriptor' : 'suscriptores', value: creator.subscribersCount }
            : { label: creator?.followersCount === 1 ? 'seguidor' : 'seguidores', value: creator?.followersCount ?? 0 },
    ];

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-4 py-4 pb-28 lg:py-8" style={themedStyle}>
                {asFanPreview ? <p className="simple-notice">Así ve tu página alguien que no está suscrito.</p> : null}
                {toast ? (
                    <div className="simple-notice" role="status">
                        <span>{toast}</span>
                        <button type="button" className="simple-link" onClick={() => setToast(null)}>Cerrar</button>
                    </div>
                ) : null}
                {upsellOffer && creator ? (
                    <div className="simple-card simple-card--signal grid gap-4 p-5">
                        <div>
                            <p className="text-xl font-semibold tracking-tight">Tienes {formatFansMoney(upsellOffer.creditApplied, upsellOffer.currency)} a favor</p>
                            <p className="mt-1">
                                Suscríbete a {upsellOffer.tierName} por {formatFansMoney(upsellOffer.discountedPrice, upsellOffer.currency)} en vez de {formatFansMoney(upsellOffer.originalPrice, upsellOffer.currency)}.
                            </p>
                        </div>
                        <button
                            type="button"
                            className="simple-card__button"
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
                        >
                            Usar mi descuento
                        </button>
                    </div>
                ) : null}

                {loading ? <CreatorProfileSkeleton /> : !creator ? (
                    <div className="grid justify-items-start gap-3 py-6">
                        <h1 className="type-page-title">No encontramos a @{handle}</h1>
                        <p className="text-(--fg-muted)">Revisa el nombre de usuario o busca en Explorar.</p>
                        <Link href="/explorar" className="simple-chip simple-chip--ink">Explorar creadores</Link>
                    </div>
                ) : (
                    <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:gap-x-10">
                        {creator.linkInBioTheme?.layoutStyle === 'minimal' ? (
                            <CreatorAvatar src={creator.avatarUrl} name={creator.displayName} size="xl" className="size-32! grayscale" />
                        ) : (
                            <div className="simple-photo">
                                {heroPhotos.length > 0
                                    ? <div className="simple-photo__track">{heroPhotos.map((src, index) => <div key={src} className="simple-photo__slide"><MediaImage src={src} alt={index === 0 ? `Foto de ${creator.displayName}` : ''} sizes="(max-width: 1023px) 100vw, 60vw" loading={index === 0 ? 'eager' : 'lazy'} className="size-full object-cover object-top grayscale" /></div>)}</div>
                                    : <div className="simple-photo__empty"><BrandIcon appId="simplefans" size="xl" variant="ghost" /><p>Aún no sube su foto</p></div>}
                            </div>
                        )}

                        <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:sticky lg:top-8">
                                <header className="panel-title-row flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <h1 className="text-[1.75rem] leading-[1.12] font-semibold tracking-tight text-pretty">{creator.displayName}</h1>
                                            <CreatorTrustMarks creatorKind={creator.creatorKind} verificationStatus={creator.verificationStatus} lane={creator.contentLane} />
                                        </div>
                                        <p className="mt-1 truncate text-(--fg-muted)">@{creator.handle}</p>
                                    </div>
                                    <SimpleMenu
                                        label="Más opciones"
                                        soft={false}
                                        items={[
                                            { label: 'Denunciar', icon: <IconFlag size={18} aria-hidden />, onSelect: () => setReportModalOpen(true) },
                                            !creator.isOwner && { label: 'Bloquear', icon: <IconBan size={18} aria-hidden />, onSelect: () => void handleBlockCreator() },
                                        ]}
                                    />
                                </header>

                                {creator.headline ? <p className="text-lg leading-snug text-pretty">{creator.headline}</p> : null}

                                <dl className="simple-facts">
                                    {facts.map((fact) => (
                                        <div key={fact.label} className="simple-stat flex-col-reverse">
                                            <dt className="simple-stat__label truncate">{fact.label}</dt>
                                            <dd className="simple-stat__value truncate">{formatCompactCount(fact.value)}</dd>
                                        </div>
                                    ))}
                                </dl>

                                {creator.isOwner ? (
                                    <SimpleAction href="/studio?tab=page" LinkComponent={Link}>Editar mi página</SimpleAction>
                                ) : (
                                    <div className="flex gap-2">
                                        <button type="button" className="simple-chip flex-1" aria-pressed={Boolean(creator.followingByMe)} onClick={() => void handleFollow()}>
                                            {creator.followingByMe ? <IconCheck size={18} aria-hidden /> : <IconPlus size={18} aria-hidden />} {creator.followingByMe ? 'Siguiendo' : 'Seguir'}
                                        </button>
                                        <button type="button" className="simple-chip flex-1" onClick={() => void handleOpenDm()}><IconMessageCircle size={18} aria-hidden /> Mensaje</button>
                                    </div>
                                )}

                                {liveRoom ? (
                                    <div className="simple-card simple-card--signal grid gap-4 p-5">
                                        <div>
                                            <p className="text-sm">En vivo ahora, {liveRoom.viewersCount} viendo</p>
                                            <p className="mt-1 text-xl leading-tight font-semibold tracking-tight">{liveRoom.title}</p>
                                        </div>
                                        <Link href="/live" className="simple-card__button">Entrar</Link>
                                    </div>
                                ) : null}

                                <div className="hidden lg:block">{subscribeAction}</div>
                                {canSubscribe && trialDays > 0 ? <p className="-mt-2 text-sm text-(--fg-muted)">Prueba gratis de {trialDays} días.</p> : null}

                                {creator.billingState?.effectiveStatus === 'paused' || creator.billingState?.effectiveStatus === 'suspended' ? (
                                    <p className="simple-notice">Este perfil no recibe suscripciones ni compras por ahora. Si ya pagaste, conservas tu acceso en Mi actividad.</p>
                                ) : null}
                                {passCode && !creator.subscribedByMe ? (
                                    <div className="simple-card simple-card--signal grid gap-4 p-5">
                                        <p className="text-xl leading-tight font-semibold tracking-tight">Te regalaron un acceso gratis</p>
                                        <button type="button" className="simple-card__button" disabled={redeemingPass} onClick={() => void handleRedeemVipPass(passCode)}>{redeemingPass ? 'Activando…' : 'Activar'}</button>
                                    </div>
                                ) : null}
                                {promoOffer ? (
                                    <p className="simple-notice">
                                        <span><strong className="font-semibold">{promoOffer.discountPct}% de descuento</strong> con el código {promoOffer.code}</span>
                                        {promoOffer.remainingUses !== null && promoOffer.remainingUses !== undefined ? <span className="text-(--fg-muted)">Quedan {promoOffer.remainingUses}</span> : null}
                                    </p>
                                ) : null}

                                {creator.bio ? <p className="leading-relaxed whitespace-pre-line text-(--fg-secondary)">{creator.bio}</p> : null}
                                {creator.isAiProfile ? <AiDisclosureBanner text={creator.aiDisclosureText} /> : null}
                                {links.length > 0 ? (
                                    <div className="flex flex-wrap gap-2">
                                        {links.map((link, index) => (
                                            <a key={`${link.url}-${index}`} href={link.url} target="_blank" rel="noreferrer" className="simple-chip max-w-full">
                                                {detectLinkPlatform(`${link.url} ${link.label}`) === 'web'
                                                    ? <IconExternalLink size={18} className="shrink-0" aria-hidden />
                                                    : <SocialPlatformIcon platform={link.label} url={link.url} size={18} className="shrink-0" />}
                                                <span className="truncate">{link.label}</span>
                                            </a>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </aside>

                        <div ref={sectionsRef} className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)] content-start gap-4 lg:scroll-mt-8">
                            <SimpleTabs
                                label="Contenido de la página"
                                value={activeSection}
                                onChange={setActiveSection}
                                items={([
                                    { id: 'posts', label: 'Publicaciones', show: true },
                                    { id: 'tiers', label: 'Planes', show: tiers.length > 0 },
                                    { id: 'collections', label: 'Packs', show: collections.length > 0 },
                                    { id: 'tips', label: 'Propinas', show: tipMenu.length > 0 },
                                    { id: 'custom', label: 'Pedidos', show: !creator.isOwner },
                                ] as const).filter((tab) => tab.show || activeSection === tab.id)}
                            />

                            <div key={activeSection} className="fans-fade-in grid grid-cols-[minmax(0,1fr)] gap-4">
                                {activeSection === 'posts' ? (posts.length === 0 ? (
                                    <div className="py-2">
                                        <h2 className="type-section-title">Aún no publica nada</h2>
                                        <p className="mt-1 text-(--fg-muted)">{creator.followingByMe ? 'Te avisaremos cuando publique.' : 'Síguelo y te avisaremos cuando publique.'}</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex items-center justify-between gap-3">
                                            <h2 className="type-section-title">Publicaciones</h2>
                                            <button type="button" className="simple-round" onClick={() => setPostsView(postsView === 'grid' ? 'list' : 'grid')} aria-label={postsView === 'grid' ? 'Ver una por una' : 'Ver en cuadrícula'}>
                                                {postsView === 'grid' ? <IconLayoutList size={20} /> : <IconLayoutGrid size={20} />}
                                            </button>
                                        </div>
                                        {postsView === 'grid' ? (
                                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                                {posts.map((post) => (
                                                    <PostTile
                                                        key={post.id}
                                                        post={post}
                                                        currency={currency}
                                                        onOpen={() => {
                                                            if (!post.isUnlocked && !post.media[0]?.isFreePreview && post.visibility === 'ppv' && post.ppvPriceAmount > 0) {
                                                                if (!user) return openAuth('login');
                                                                openCheckout({ kind: 'ppv_post', creator: post.creator, postId: post.id, amount: post.ppvPriceAmount, currency: post.currency, title: post.caption });
                                                                return;
                                                            }
                                                            setPreviewPost(post);
                                                        }}
                                                    />
                                                ))}
                                            </div>
                                        ) : posts.map((post) => <FeedPostCard key={post.id} own={creator.isOwner} post={post} displayCurrency={currency} onOpenCheckout={openCheckout} onMutated={() => void loadProfile()} />)}
                                    </>
                                )) : null}

                                {activeSection === 'collections' ? (
                                    <>
                                        <div>
                                            <h2 className="type-section-title">Packs</h2>
                                            <p className="mt-1 text-(--fg-muted)">Los compras una vez y quedan en Mi actividad para siempre.</p>
                                        </div>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                            {collections.map((col) => (
                                                <article key={col.id} className="simple-listing cursor-default!">
                                                    <div className="simple-listing__media">
                                                        {col.coverUrl
                                                            ? <img src={col.coverUrl} alt="" className={`size-full object-cover ${col.alreadyOwned ? '' : 'scale-110 blur-md'}`} />
                                                            : <div className="simple-listing__empty"><BrandIcon appId="simplefans" size="xl" variant="ghost" /></div>}
                                                        <div className="simple-listing__chips"><span>{col.itemsCount} {col.itemsCount === 1 ? 'archivo' : 'archivos'}</span></div>
                                                    </div>
                                                    <div className="simple-listing__body gap-3!">
                                                        <div>
                                                            <h3 className="text-xl leading-tight font-semibold tracking-tight">{col.title}</h3>
                                                            {col.description ? <p className="mt-1 text-(--fg-muted)">{col.description}</p> : null}
                                                        </div>
                                                        {col.alreadyOwned ? <Link href="/actividad" className="simple-chip simple-chip--soft mt-auto">Ver en Mi actividad</Link> : (
                                                            <button
                                                                type="button"
                                                                className="simple-chip simple-chip--ink mt-auto"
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
                                                                        promoCode: activePromo,
                                                                        returnPath: `/creador/${creator.handle}`,
                                                                    });
                                                                }}
                                                            >
                                                                Comprar por {priceIn(col.priceAmount, col.currency, currency)}
                                                            </button>
                                                        )}
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    </>
                                ) : null}

                                {activeSection === 'tiers' ? (tiers.length === 0 ? (
                                    <div className="py-2">
                                        <h2 className="type-section-title">Aún no tiene planes</h2>
                                        <p className="mt-1 text-(--fg-muted)">Síguelo gratis para saber cuando los abra.</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <h2 className="type-section-title">Elige tu plan</h2>
                                            <CurrencySelect value={currency} onChange={setCurrency} />
                                        </div>
                                        <div className={`grid gap-4 ${tiers.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                                            {sortedTiers.map((tier) => {
                                                const recommended = sortedTiers.length > 1 && tier.id === sortedTiers[Math.floor(sortedTiers.length / 2)].id;
                                                const months = Math.max(1, Math.round(tier.billingPeriodDays / 30));
                                                const perMonth = convertFansAmount(tier.priceAmount, tier.currency, currency) / months;
                                                const monthly = sortedTiers.find((item) => item.billingPeriodDays <= 31);
                                                const savings = monthly && months > 1 ? Math.round((1 - perMonth / convertFansAmount(monthly.priceAmount, monthly.currency, currency)) * 100) : 0;
                                                return (
                                                    <article key={tier.id} className={`simple-card flex flex-col gap-4 p-5 ${recommended ? 'simple-card--signal' : ''}`}>
                                                        <div>
                                                            <h3 className="text-lg font-semibold">{tier.name}</h3>
                                                            <p className="mt-2 text-[1.75rem] leading-none font-semibold tracking-tight">{priceIn(tier.priceAmount, tier.currency, currency)}</p>
                                                            <p className="mt-2 text-sm">
                                                                {months === 1 ? 'al mes' : `cada ${months} meses, ${formatFansMoney(perMonth, currency)} al mes`}
                                                                {savings >= 5 ? `. Ahorras ${savings}%` : ''}
                                                            </p>
                                                        </div>
                                                        {tier.description ? <p>{tier.description}</p> : null}
                                                        {tier.perksJson?.length ? (
                                                            <ul className="grid gap-2">
                                                                {tier.perksJson.map((perk) => <li key={perk} className="flex items-start gap-2"><IconCheck size={20} className="mt-0.5 shrink-0" aria-hidden /> {perk}</li>)}
                                                            </ul>
                                                        ) : null}
                                                        {!creator.isOwner ? (
                                                            <button
                                                                type="button"
                                                                className={`mt-auto ${recommended ? 'simple-card__button' : 'simple-chip simple-chip--soft min-h-14! w-full font-semibold!'}`}
                                                                onClick={() => {
                                                                    if (!user) return openAuth('login');
                                                                    openCheckout({ kind: 'subscription', creator, tierId: tier.id, tierName: tier.name, amount: tier.priceAmount, currency: tier.currency });
                                                                }}
                                                            >
                                                                {creator.subscribedByMe ? 'Renovar o cambiar' : tier.trialDays && tier.trialDays > 0 ? `Probar ${tier.trialDays} días gratis` : 'Suscribirme'}
                                                            </button>
                                                        ) : null}
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    </>
                                )) : null}

                                {activeSection === 'tips' ? (
                                    <>
                                        <h2 className="type-section-title">Aportes</h2>
                                        <ul className="simple-card px-5 py-2">
                                            {tipMenu.map((item) => (
                                                <li key={item.id} className="simple-row">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="simple-row__title simple-row__title--wrap">{item.title}</span>
                                                        {item.description ? <span className="mt-0.5 block text-sm text-(--fg-muted)">{item.description}</span> : null}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="simple-chip simple-chip--ink"
                                                        onClick={() => {
                                                            if (!user) return openAuth('login');
                                                            setCheckoutTarget({ kind: 'tip', creator, amount: item.priceAmount, currency: item.currency, tipMenuItemId: item.id, title: item.title });
                                                        }}
                                                    >
                                                        {priceIn(item.priceAmount, item.currency, currency)}
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    </>
                                ) : null}

                                {activeSection === 'custom' ? (
                                    <form onSubmit={handleCustomRequest} className="simple-card grid gap-4 p-5">
                                        <div>
                                            <h2 className="text-xl font-semibold tracking-tight">Pídele algo solo para ti</h2>
                                            <p className="mt-1 text-(--fg-muted)">Cuéntale qué quieres y cuánto ofreces.</p>
                                        </div>
                                        <textarea required rows={4} value={customPrompt} onChange={(e) => setCustomPrompt(e.target.value)} aria-label="Qué quieres pedir" placeholder="Un saludo de cumpleaños para mi hermana" className="form-textarea" />
                                        <label className="grid gap-2">
                                            <span className="font-semibold">Tu oferta en {creator.currency}</span>
                                            <input type="number" min={1} inputMode="numeric" value={customOffer} onChange={(e) => setCustomOffer(e.target.value)} className="form-input" />
                                        </label>
                                        <SimpleAction type="submit">Enviar pedido</SimpleAction>
                                    </form>
                                ) : null}
                            </div>

                            {agendaIntegration && agendaIntegration.services.length > 0 ? (
                                <section className="mt-4 grid gap-3">
                                    <h2 className="type-section-title">Reserva una sesión 1 a 1</h2>
                                    <ul className="simple-card px-5 py-2">
                                        {agendaIntegration.services.slice(0, 4).map((service) => (
                                            <li key={service.id} className="simple-row">
                                                <a href={agendaIntegration.bookingUrl} target="_blank" rel="noreferrer" className="simple-row__main">
                                                    <span className="min-w-0 flex-1">
                                                        <span className="simple-row__title simple-row__title--wrap">{service.name}</span>
                                                        <span className="simple-row__detail">{service.durationMinutes} minutos, {service.isOnline ? 'en línea' : 'presencial'}</span>
                                                    </span>
                                                    <span className="simple-row__end font-semibold">{formatFansMoney(service.price, (service.currency as FansCurrencyCode) || currency)}</span>
                                                </a>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ) : null}
                        </div>
                    </div>
                )}

                {subscribeAction ? <div className="simple-dock" data-away={checkoutTarget || previewPost || activeSection === 'tiers' ? '' : undefined}>{subscribeAction}</div> : null}
            </div>

            {reportModalOpen && creator ? (
                <PanelScrollModal
                    title={`Denunciar a @${creator.handle}`}
                    description="Cuéntanos qué pasa y lo revisa nuestro equipo."
                    onClose={() => setReportModalOpen(false)}
                    size="md"
                    footer={(
                        <div className="modal-actions">
                            <PanelButton variant="secondary" onClick={() => setReportModalOpen(false)}>Cancelar</PanelButton>
                            <PanelButton type="submit" form="fans-report-form">Enviar denuncia</PanelButton>
                        </div>
                    )}
                >
                    <form id="fans-report-form" onSubmit={handleSubmitReport} className="space-y-3">
                        <select aria-label="Motivo del reporte"
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            className="form-select"
                        >
                            <option value="minor_safety">Posible menor de edad</option>
                            <option value="non_consensual">Contenido sin consentimiento de quien aparece</option>
                            <option value="impersonation">Se hace pasar por otra persona</option>
                            <option value="undisclosed_ai">Usa IA y no lo dice</option>
                            <option value="fraud_catfishing">Engaño o estafa</option>
                            <option value="copyright">Contenido robado</option>
                        </select>
                        <textarea
                            rows={3}
                            value={reportDetails}
                            onChange={(e) => setReportDetails(e.target.value)}
                            placeholder="Qué pasó"
                            className="form-textarea min-h-0"
                        />
                    </form>
                </PanelScrollModal>
            ) : null}

            {previewPost ? (
                <PanelScrollShell ariaLabel="Publicación" onClose={() => setPreviewPost(null)} size="xl" height="tall" bodyClassName="p-0!">
                    <FeedPostCard
                        own={creator?.isOwner}
                        post={posts.find((p) => p.id === previewPost.id) ?? previewPost}
                        displayCurrency={currency}
                        onOpenCheckout={openCheckout}
                        onMutated={() => void loadProfile()}
                        onClose={() => setPreviewPost(null)}
                    />
                </PanelScrollShell>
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
        <Suspense fallback={null}>
            <CreatorProfileContent />
        </Suspense>
    );
}

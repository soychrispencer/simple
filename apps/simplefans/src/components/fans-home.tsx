'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconAdjustmentsHorizontal, IconPlus, IconX } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    convertFansAmount,
    formatFansMoney,
    trackFansPostView,
    useFansDisplayCurrency,
    type FansCreatorSummary,
    type FansFeedPost,
    type FansLiveRoom,
    type FansUpsellTier,
} from '@/lib/fans-api';
import { CATEGORIES, type FansCategory } from '@/lib/categories';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { CreatorMonth, CreatorPending } from '@/components/creator-today-card';
import { useCreatorToday } from '@/lib/creator-today';
import { ExploreCreatorCard, type ExploreCreator } from '@/components/explore-creator-card';
import { FansGuestLanding } from '@/components/fans-guest-landing';
import { SimpleListCard, SimpleLoading, SimpleTabs } from '@simple/ui/layout';
import { PanelHomeAction, PanelHomeHeader, useEscapeClose } from '@simple/ui/panel';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, FeedSkeleton } from '@/components/fans-ui';
import { FeedPostCard } from '@/components/feed-post-card';
import { StoryViewer } from '@/components/story-viewer';
import { VideosVerticalViewer } from '@/components/videos-viewer';
import {
    CREATOR_STATE_EVENT,
    POST_CREATED_EVENT,
    getCachedCreatorProfile,
    openPublishModal,
    type CreatorQuickProfile,
} from '@/lib/publish-bus';

type Props = {
    /** Llegó sin sesión: se muestra la portada sin esperar a comprobarla. */
    guest: boolean;
    /** Creadores para la portada, ya listos. */
    initialCreators: ExploreCreator[] | null;
};

export function FansHome({ guest, initialCreators }: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, authLoading, openAuth } = useAuth();
    const initialTab = searchParams.get('tab') === 'following' ? 'following' : 'for_you';
    const initialView = searchParams.get('view') === 'videos' ? 'videos' : 'cards';
    const initialTag = searchParams.get('tag') ?? '';

    const [currency, setCurrency] = useFansDisplayCurrency();
    const [tab, setTab] = useState<'for_you' | 'following'>(initialTab);
    const [viewMode, setViewMode] = useState<'cards' | 'videos'>(initialView);
    const [onlyVideoPosts, setOnlyVideoPosts] = useState(false);
    const [exploreCategory, setExploreCategory] = useState<FansCategory>('all');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [kindFilter, setKindFilter] = useState<'all' | 'human' | 'ai'>('all');
    const [laneFilter, setLaneFilter] = useState<'all' | 'sfw' | 'adult_verified'>('all');
    const [searchInput, setSearchInput] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const [activeTag, setActiveTag] = useState(initialTag);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [nextOffset, setNextOffset] = useState(0);
    const [ageGateOpen, setAgeGateOpen] = useState(false);
    const [pendingLane, setPendingLane] = useState<'adult_verified' | null>(null);
    const [posts, setPosts] = useState<FansFeedPost[]>([]);
    const [stories, setStories] = useState<FansFeedPost[]>([]);
    const [liveRooms, setLiveRooms] = useState<FansLiveRoom[]>([]);
    const [recommendedCreators, setRecommendedCreators] = useState<Array<FansCreatorSummary & { minPriceAmount?: number | null }>>([]);
    // Suscripciones del fan para la barra lateral de escritorio (solo se piden en pantallas anchas).
    const [mySubs, setMySubs] = useState<Array<{
        id: string;
        status: string;
        expiresAt: string;
        autoRenew?: boolean;
        creator?: { handle?: string; displayName?: string; avatarUrl?: string | null };
    }>>([]);
    useEffect(() => {
        if (!user || typeof window === 'undefined' || !window.matchMedia('(min-width: 1280px)').matches) return;
        let active = true;
        void fansFetch<{ subscriptions?: typeof mySubs }>('/api/fans/library').then((res) => {
            if (!active || !res.ok) return;
            const now = Date.now();
            setMySubs((res.subscriptions ?? [])
                .filter((sub) => sub.status === 'active' && new Date(sub.expiresAt).getTime() > now)
                .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime())
                .slice(0, 4));
        });
        return () => {
            active = false;
        };
    }, [user?.id]);
    const [seenStoryIds, setSeenStoryIds] = useState<string[]>([]);
    const [storyMuted, setStoryMuted] = useState(true);
    const [activeStory, setActiveStory] = useState<FansFeedPost | null>(null);
    useEscapeClose(activeStory !== null, () => setActiveStory(null));

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem('simplefans:seen-stories');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) setSeenStoryIds(parsed.filter((v) => typeof v === 'string'));
            }
        } catch {
            // Ignore storage access failures
        }
    }, []);

    useEffect(() => {
        if (!activeStory?.id) return;
        trackFansPostView(activeStory.id);
        setSeenStoryIds((prev) => {
            if (prev.includes(activeStory.id)) return prev;
            const next = [...prev.slice(-49), activeStory.id];
            try {
                window.localStorage.setItem('simplefans:seen-stories', JSON.stringify(next));
            } catch {
                // Ignore storage errors
            }
            return next;
        });
    }, [activeStory?.id]);
    const [storyProgress, setStoryProgress] = useState(0);
    const [storyReplyDraft, setStoryReplyDraft] = useState('');
    const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
    const [toast, setToast] = useState<string | null>(null);
    const [upsellOffer, setUpsellOffer] = useState<(FansUpsellTier & { creator?: FansCreatorSummary }) | null>(null);
    const today = useCreatorToday();
    const [creatorQuick, setCreatorQuick] = useState<CreatorQuickProfile | null>(() => getCachedCreatorProfile());

    useEffect(() => {
        const onCreatorState = (ev: Event) => {
            setCreatorQuick((ev as CustomEvent<CreatorQuickProfile | null>).detail ?? null);
        };
        window.addEventListener(CREATOR_STATE_EVENT, onCreatorState);
        return () => window.removeEventListener(CREATOR_STATE_EVENT, onCreatorState);
    }, []);

    useEffect(() => {
        const paramTab = searchParams.get('tab');
        const paramView = searchParams.get('view');
        if (paramTab === 'explore') {
            router.replace('/explorar');
            return;
        }
        if (paramTab === 'following') {
            setTab('following');
        } else if (paramView === 'videos') {
            setViewMode('videos');
        } else if (!paramTab && !paramView) {
            setTab('for_you');
            setViewMode('cards');
            setFiltersOpen(false);
        }
    }, [searchParams, router]);

    useEffect(() => {
        if (!activeStory || stories.length === 0) {
            setStoryProgress(0);
            return;
        }
        setStoryProgress(0);
        const timer = window.setInterval(() => {
            setStoryProgress((prev) => {
                if (storyReplyDraft.trim()) return prev;
                if (prev >= 100) {
                    const idx = stories.findIndex((s) => s.id === activeStory.id);
                    const nextStory = idx >= 0 && idx < stories.length - 1 ? stories[idx + 1] : null;
                    if (nextStory) {
                        setActiveStory(nextStory);
                        return 0;
                    }
                    setActiveStory(null);
                    return 0;
                }
                return prev + 2.5;
            });
        }, 150);
        return () => window.clearInterval(timer);
    }, [activeStory, stories, storyReplyDraft]);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
        return () => clearTimeout(t);
    }, [searchInput]);

    const loadFeed = useCallback(async () => {
        setLoading(true);
        const pageLimit = viewMode === 'videos' ? 20 : 3;
        const qs = new URLSearchParams({
            tab,
            kind: kindFilter,
            lane: laneFilter,
            limit: String(pageLimit),
            offset: '0',
            ...(exploreCategory !== 'all' ? { category: exploreCategory } : {}),
            ...(viewMode === 'videos' && onlyVideoPosts ? { media: 'videos' } : {}),
            ...(debouncedQuery ? { q: debouncedQuery } : {}),
            ...(activeTag ? { tag: activeTag } : {}),
        });
        const [feedRes, liveRes, exploreRes] = await Promise.all([
            fansFetch<{ posts: FansFeedPost[]; hasMore?: boolean; nextOffset?: number; stories: FansFeedPost[] }>(
                `/api/fans/feed?${qs.toString()}`,
            ),
            fansFetch<{ rooms: FansLiveRoom[] }>('/api/fans/live'),
            fansFetch<{ creators?: Array<FansCreatorSummary & { minPriceAmount?: number | null }> }>('/api/fans/explore'),
        ]);
        if (feedRes.ok) {
            setPosts(feedRes.posts ?? []);
            setHasMore(Boolean(feedRes.hasMore));
            setNextOffset(feedRes.nextOffset ?? (feedRes.posts?.length ?? 0));
            setStories(feedRes.stories ?? []);
        }
        if (liveRes.ok) {
            setLiveRooms(liveRes.rooms ?? []);
        }
        if (exploreRes.ok && Array.isArray(exploreRes.creators)) {
            setRecommendedCreators(exploreRes.creators.slice(0, 10));
        }
        setLoading(false);
    }, [user?.id, tab, kindFilter, laneFilter, exploreCategory, viewMode, onlyVideoPosts, debouncedQuery, activeTag]);

    useEffect(() => {
        const onCreated = () => {
            void loadFeed();
        };
        window.addEventListener(POST_CREATED_EVENT, onCreated);
        return () => window.removeEventListener(POST_CREATED_EVENT, onCreated);
    }, [loadFeed]);

    useEffect(() => {
        if (!user || !searchParams.get('fans_order')) return;
        let active = true;
        void confirmMercadoPagoRedirectFromUrl(window.location.search).then((res) => {
            if (!active || !res.handled) return;
            setToast(res.message ?? (res.ok ? 'Pago confirmado.' : 'Pago no completado.'));
            if (res.upsellTier) setUpsellOffer(res.upsellTier);
            window.history.replaceState(null, '', '/');
            if (res.ok) void loadFeed();
        });
        return () => {
            active = false;
        };
    }, [user, searchParams, loadFeed]);

    async function loadMoreFeed() {
        if (loadingMore || !hasMore) return;
        setLoadingMore(true);
        const qs = new URLSearchParams({
            tab,
            kind: kindFilter,
            lane: laneFilter,
            limit: '3',
            offset: String(nextOffset),
            ...(exploreCategory !== 'all' ? { category: exploreCategory } : {}),
            ...(viewMode === 'videos' && onlyVideoPosts ? { media: 'videos' } : {}),
            ...(debouncedQuery ? { q: debouncedQuery } : {}),
            ...(activeTag ? { tag: activeTag } : {}),
        });
        const feedRes = await fansFetch<{ posts: FansFeedPost[]; hasMore?: boolean; nextOffset?: number }>(
            `/api/fans/feed?${qs.toString()}`,
        );
        if (feedRes.ok) {
            const incoming = feedRes.posts ?? [];
            setPosts((prev) => {
                const seen = new Set(prev.map((p) => p.id));
                return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
            });
            setHasMore(Boolean(feedRes.hasMore));
            setNextOffset(feedRes.nextOffset ?? nextOffset + incoming.length);
        }
        setLoadingMore(false);
    }

    async function handleQuickStoryReply(e: React.FormEvent) {
        e.preventDefault();
        if (!user) return openAuth('login');
        if (!activeStory || !storyReplyDraft.trim()) return;
        const convRes = await fansFetch<{ conversation?: { id: string } }>('/api/fans/messages/conversations', {
            method: 'POST',
            body: JSON.stringify({ creatorProfileId: activeStory.creator.id }),
        });
        if (convRes.ok && convRes.conversation?.id) {
            const sendRes = await fansFetch(`/api/fans/messages/conversations/${convRes.conversation.id}/send`, {
                method: 'POST',
                body: JSON.stringify({ body: `[Historia] ${storyReplyDraft.trim()}` }),
            });
            if (sendRes.ok) {
                setStoryReplyDraft('');
                setToast('Respuesta enviada a sus mensajes.');
            }
        }
    }

    useEffect(() => {
        void loadFeed();
    }, [loadFeed]);

    async function handleStoryVote(postId: string, optionKey: string) {
        if (!user) return openAuth('login');
        const res = await fansFetch(`/api/fans/posts/${postId}/story-vote`, {
            method: 'POST',
            body: JSON.stringify({ optionKey }),
        });
        if (res.ok) {
            setToast('Voto registrado.');
            void loadFeed();
            setActiveStory((prev) => prev ? { ...prev, myStoryVote: optionKey } : null);
        }
    }

    async function handleFollowRecommended(creatorId: string) {
        if (!user) return openAuth('login');
        const res = await fansFetch<{ following?: boolean }>(`/api/fans/follow/${creatorId}`, {
            method: 'POST',
        });
        if (res.ok) {
            setRecommendedCreators((prev) => prev.map((c) => (
                c.id === creatorId ? { ...c, followingByMe: Boolean(res.following) } : c
            )));
        }
    }

    if (authLoading && !guest) {
        return <div className="grid min-h-dvh place-items-center bg-(--bg) text-(--fg)"><SimpleLoading /></div>;
    }

    if (!user) {
        return <FansGuestLanding currency={currency} onCurrencyChange={setCurrency} liveRooms={liveRooms} initialCreators={initialCreators} />;
    }

    const activeFilterCount = [kindFilter !== 'all', laneFilter !== 'all', exploreCategory !== 'all', Boolean(activeTag), Boolean(searchInput), onlyVideoPosts].filter(Boolean).length;
    const clearFilters = () => {
        setKindFilter('all');
        setLaneFilter('all');
        setExploreCategory('all');
        setActiveTag('');
        setSearchInput('');
        setOnlyVideoPosts(false);
    };
    const isLiveCreator = (creatorHandle: string) => liveRooms.some((room) => room.hostHandle === creatorHandle || room.coHostHandle === creatorHandle);
    const suggestions = recommendedCreators.filter((creator) => !creator.followingByMe);
    const suggestionRow = (className = '') => suggestions.length === 0 ? null : (
        <section className={`grid grid-cols-[minmax(0,1fr)] gap-3 py-2 ${className}`}>
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="type-section-title">Para descubrir</h2>
                <Link href="/explorar" className="simple-link">Ver todos</Link>
            </div>
            <div className="simple-listing-row auto-cols-[11.5rem]!">
                {suggestions.map((creator) => (
                    <ExploreCreatorCard key={creator.id} cr={creator} displayCurrency={currency} isLive={isLiveCreator(creator.handle)} onFollowToggle={(id) => void handleFollowRecommended(id)} />
                ))}
            </div>
        </section>
    );

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            {/* En el teléfono, «Publicar» está en la barra de abajo y el muro empieza de inmediato. */}
            <div className="container-app max-lg:hidden">
                <PanelHomeHeader
                    title={today && today.pending.length > 0 ? `Tienes ${today.pending.length} ${today.pending.length === 1 ? 'pendiente' : 'pendientes'}` : 'Lo nuevo de hoy'}
                    actions={creatorQuick
                        ? <PanelHomeAction label="Publicar" onClick={() => openPublishModal({ profileId: creatorQuick.id })} />
                        : <PanelHomeAction label="Crear mi página" href="/studio" />}
                />
            </div>
            <div className={`container-app py-4 lg:pt-6 lg:pb-8 ${viewMode === 'cards' ? 'grid grid-cols-[minmax(0,1fr)] items-start gap-8 xl:grid-cols-[minmax(0,38rem)_22rem] xl:justify-center' : ''}`}>
                <div className="simple-enter mx-auto grid w-full max-w-[38rem] min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
                    <h1 className="sr-only lg:hidden">Inicio</h1>

                    {today && today.pending.length > 0 ? <div className="xl:hidden"><CreatorPending today={today} /></div> : null}

                    {stories.length > 0 || creatorQuick ? (
                        <section aria-label="Historias de hoy" className="simple-scroll-row -mx-(--container-pad) gap-4! px-(--container-pad) py-1">
                            {creatorQuick ? (
                                <button type="button" onClick={() => openPublishModal({ profileId: creatorQuick.id })} className="grid shrink-0 justify-items-center gap-1.5 text-sm">
                                    <span className="relative">
                                        <CreatorAvatar src={creatorQuick.avatarUrl} name={creatorQuick.displayName} size="lg" />
                                        <span className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full bg-(--fg) text-(--bg)"><IconPlus size={14} stroke={2.5} /></span>
                                    </span>
                                    Tu historia
                                </button>
                            ) : null}
                            {stories.map((story) => (
                                <button key={story.id} type="button" onClick={() => setActiveStory(story)} className="grid w-20 shrink-0 justify-items-center gap-1.5 text-sm">
                                    <span className={`rounded-full p-[3px] outline-2 ${seenStoryIds.includes(story.id) ? 'outline-(--border)' : 'outline-(--app-color)'}`}>
                                        <CreatorAvatar src={story.creator.avatarUrl} name={story.creator.displayName} size="lg" className="size-[3.75rem]!" />
                                    </span>
                                    <span className="w-full truncate text-center">{isLiveCreator(story.creator.handle) ? 'En vivo' : story.creator.displayName.split(' ')[0]}</span>
                                </button>
                            ))}
                        </section>
                    ) : null}

                    <div className="flex items-center gap-2">
                        <SimpleTabs
                            label="Qué ver"
                            bleed={false}
                            className="flex-1"
                            items={[{ id: 'for_you', label: 'Para ti' }, { id: 'following', label: 'Siguiendo' }, { id: 'videos', label: 'Videos' }] as const}
                            value={viewMode === 'videos' ? 'videos' : tab}
                            onChange={(id) => {
                                if (id === 'videos') return setViewMode('videos');
                                setTab(id);
                                setViewMode('cards');
                            }}
                        />
                        <button type="button" className="simple-round relative" onClick={() => setFiltersOpen((open) => !open)} aria-label="Buscar y filtrar" aria-expanded={filtersOpen}>
                            <IconAdjustmentsHorizontal size={20} />
                            {activeFilterCount > 0 ? <span className="simple-count simple-count--bar">{activeFilterCount}</span> : null}
                        </button>
                    </div>

                    {filtersOpen ? (
                        <div className="simple-card animate-slide-down grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
                            <input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} aria-label="Buscar publicaciones" placeholder="Creador, tema o etiqueta" className="form-input" />
                            <SimpleTabs filter soft bleed={false} className="-mx-5 px-5" label="Tema" items={CATEGORIES} value={exploreCategory} onChange={setExploreCategory} />
                            <div className="flex flex-wrap gap-2">
                                {([['human', 'Solo personas'], ['ai', 'Solo IA']] as const).map(([id, label]) => (
                                    <button key={id} type="button" className="simple-chip simple-chip--soft" aria-pressed={kindFilter === id} onClick={() => setKindFilter(kindFilter === id ? 'all' : id)}>{label}</button>
                                ))}
                                {([['sfw', 'Para todo público'], ['adult_verified', '+18']] as const).map(([id, label]) => (
                                    <button
                                        key={id}
                                        type="button"
                                        className="simple-chip simple-chip--soft"
                                        aria-pressed={laneFilter === id}
                                        onClick={() => {
                                            if (id === 'adult_verified' && !hasConfirmedAge18()) {
                                                setPendingLane('adult_verified');
                                                setAgeGateOpen(true);
                                                return;
                                            }
                                            setLaneFilter(laneFilter === id ? 'all' : id);
                                        }}
                                    >
                                        {label}
                                    </button>
                                ))}
                                {viewMode === 'videos' ? <button type="button" className="simple-chip simple-chip--soft" aria-pressed={onlyVideoPosts} onClick={() => setOnlyVideoPosts((only) => !only)}>Sin fotos</button> : null}
                            </div>
                            {activeFilterCount > 0 ? <button type="button" className="simple-link justify-self-start" onClick={clearFilters}>Quitar filtros</button> : null}
                        </div>
                    ) : activeTag ? (
                        <button type="button" className="simple-chip justify-self-start" onClick={() => setActiveTag('')}>#{activeTag} <IconX size={16} aria-label="Quitar etiqueta" /></button>
                    ) : null}

                    {toast ? (
                        <div className="simple-notice" role="status">
                            <span>{toast}</span>
                            <button type="button" className="simple-link" onClick={() => setToast(null)}>Cerrar</button>
                        </div>
                    ) : null}
                    {upsellOffer ? (
                        <div className="simple-card simple-card--signal grid gap-4 p-5">
                            <div>
                                <p className="text-xl font-semibold tracking-tight">Tienes {formatFansMoney(upsellOffer.creditApplied, upsellOffer.currency)} a favor</p>
                                <p className="mt-1">Suscríbete a {upsellOffer.tierName} por {formatFansMoney(upsellOffer.discountedPrice, upsellOffer.currency)} en vez de {formatFansMoney(upsellOffer.originalPrice, upsellOffer.currency)}.</p>
                            </div>
                            <button
                                type="button"
                                className="simple-card__button"
                                onClick={() => {
                                    if (upsellOffer.creator) {
                                        setCheckoutTarget({
                                            kind: 'subscription',
                                            creator: upsellOffer.creator,
                                            tierId: upsellOffer.tierId,
                                            tierName: upsellOffer.tierName,
                                            amount: upsellOffer.discountedPrice,
                                            currency: upsellOffer.currency,
                                            upgradeFromPostId: upsellOffer.postId,
                                        });
                                    }
                                    setUpsellOffer(null);
                                }}
                            >
                                {upsellOffer.creator ? 'Usar mi descuento' : 'Entendido'}
                            </button>
                        </div>
                    ) : null}

                    {loading ? <FeedSkeleton count={2} /> : viewMode === 'videos' ? (
                        <VideosVerticalViewer posts={posts} displayCurrency={currency} onOpenCheckout={setCheckoutTarget} onTagClick={(tag) => { setActiveTag(tag); setViewMode('cards'); }} />
                    ) : posts.length === 0 ? (
                        <>
                            <div className="grid justify-items-start gap-3 py-2">
                                <h2 className="type-section-title">{activeFilterCount > 0 ? 'No hay publicaciones así' : tab === 'following' ? 'Aún no sigues a nadie' : 'Aún no hay publicaciones'}</h2>
                                <p className="text-(--fg-muted)">{activeFilterCount > 0 ? 'Prueba quitando los filtros.' : 'Sigue a creadores y aquí verás lo que publican.'}</p>
                                {activeFilterCount > 0
                                    ? <button type="button" className="simple-chip" onClick={clearFilters}>Quitar filtros</button>
                                    : <Link href="/explorar" className="simple-chip simple-chip--ink">Explorar creadores</Link>}
                            </div>
                            {suggestionRow()}
                        </>
                    ) : (
                        <>
                            {posts.map((post, index) => (
                                <Fragment key={post.id}>
                                    <FeedPostCard post={post} displayCurrency={currency} onOpenCheckout={setCheckoutTarget} onMutated={() => void loadFeed()} onTagClick={setActiveTag} />
                                    {/* En computador las sugerencias van al costado. */}
                                    {index === Math.min(1, posts.length - 1) && tab === 'for_you' ? suggestionRow('xl:hidden') : null}
                                </Fragment>
                            ))}
                            {hasMore ? <button type="button" disabled={loadingMore} onClick={() => void loadMoreFeed()} className="simple-chip justify-self-center">{loadingMore ? 'Cargando…' : 'Ver más'}</button> : null}
                        </>
                    )}
                </div>

                {viewMode === 'cards' ? (
                    <aside className="sticky top-8 hidden gap-4 pt-16 xl:grid">
                        {today ? <><CreatorPending today={today} /><CreatorMonth today={today} currency={currency} /></> : null}
                        {liveRooms.length > 0 ? (
                            <section className="simple-card simple-card--signal p-5">
                                <h2 className="text-xl font-semibold tracking-tight">En vivo ahora</h2>
                                {liveRooms.slice(0, 3).map((room) => (
                                    <Link key={room.id} href="/live" className="mt-4 flex items-center gap-3">
                                        <CreatorAvatar src={room.hostAvatarUrl} name={room.hostDisplayName} />
                                        <span className="min-w-0"><span className="line-clamp-2 block leading-snug font-semibold">{room.title}</span><span className="block truncate text-sm">{room.hostDisplayName}, {room.viewersCount} viendo</span></span>
                                    </Link>
                                ))}
                            </section>
                        ) : null}
                        {mySubs.length > 0 ? (
                            <SimpleListCard title="Tus suscripciones" seeAll={{ href: '/actividad?section=subs', label: 'Ver todas' }} LinkComponent={Link}>
                                    {mySubs.map((sub) => {
                                        const days = Math.max(0, Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86_400_000));
                                        return (
                                            <li key={sub.id} className="simple-row">
                                                <Link href={`/creador/${sub.creator?.handle ?? ''}`} className="simple-row__main">
                                                    <CreatorAvatar src={sub.creator?.avatarUrl} name={sub.creator?.displayName} />
                                                    <span className="min-w-0"><span className="simple-row__title">{sub.creator?.displayName ?? `@${sub.creator?.handle}`}</span><span className="simple-row__detail">{sub.autoRenew ? 'Se renueva' : 'Vence'} {days === 0 ? 'hoy' : `en ${days} ${days === 1 ? 'día' : 'días'}`}</span></span>
                                                </Link>
                                            </li>
                                        );
                                    })}
                            </SimpleListCard>
                        ) : null}
                        {suggestions.length > 0 ? (
                            <SimpleListCard title="Para descubrir" seeAll={{ href: '/explorar', label: 'Ver todos' }} LinkComponent={Link}>
                                    {suggestions.slice(0, 4).map((creator) => (
                                        <li key={creator.id} className="simple-row">
                                            <Link href={`/creador/${creator.handle}`} className="simple-row__main">
                                                <CreatorAvatar src={creator.avatarUrl} name={creator.displayName} />
                                                <span className="min-w-0"><span className="simple-row__title">{creator.displayName}</span><span className="simple-row__detail">{typeof creator.minPriceAmount === 'number' ? `${formatFansMoney(convertFansAmount(creator.minPriceAmount, creator.currency, currency), currency)} al mes` : 'Gratis'}</span></span>
                                            </Link>
                                            <button type="button" className="simple-chip" onClick={() => void handleFollowRecommended(creator.id)} aria-label={`Seguir a ${creator.displayName}`}>Seguir</button>
                                        </li>
                                    ))}
                            </SimpleListCard>
                        ) : null}
                    </aside>
                ) : null}
            </div>

            {activeStory ? (
                <StoryViewer
                    story={activeStory}
                    stories={stories}
                    progress={storyProgress}
                    muted={storyMuted}
                    reply={storyReplyDraft}
                    live={isLiveCreator(activeStory.creator.handle)}
                    onSelect={setActiveStory}
                    onToggleMuted={() => setStoryMuted((muted) => !muted)}
                    onReplyChange={setStoryReplyDraft}
                    onReply={handleQuickStoryReply}
                    onVote={(key) => void handleStoryVote(activeStory.id, key)}
                    onTip={() => {
                        const { creator } = activeStory;
                        setActiveStory(null);
                        setCheckoutTarget({ kind: 'tip', creator, amount: 5, currency: creator.currency, title: `Propina para @${creator.handle}` });
                    }}
                />
            ) : null}

            <CheckoutBottomSheet
                target={checkoutTarget}
                onClose={() => setCheckoutTarget(null)}
                onSuccess={(msg, upsell) => {
                    const lastCreator = checkoutTarget && 'creator' in checkoutTarget ? checkoutTarget.creator : undefined;
                    setCheckoutTarget(null);
                    setToast(msg);
                    if (upsell) setUpsellOffer({ ...upsell, creator: lastCreator });
                    void loadFeed();
                }}
            />
            <AgeGate18Modal
                open={ageGateOpen}
                onConfirm={() => {
                    setConfirmedAge18();
                    setAgeGateOpen(false);
                    if (pendingLane) {
                        setLaneFilter(pendingLane);
                        setPendingLane(null);
                    }
                }}
                onCancel={() => {
                    setAgeGateOpen(false);
                    setPendingLane(null);
                }}
            />
        </FansShell>
    );
}

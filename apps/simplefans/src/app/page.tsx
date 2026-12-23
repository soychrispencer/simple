'use client';

import Link from 'next/link';
import { Fragment, Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconAdjustmentsHorizontal,
    IconCheck,
    IconChevronLeft,
    IconChevronRight,
    IconCoin,
    IconFlame,
    IconLayoutList,
    IconLivePhoto,
    IconMovie,
    IconPhoto,
    IconPlus,
    IconRobot,
    IconSearch,
    IconSend,
    IconSparkles,
    IconUsers,
    IconVolume,
    IconVolumeOff,
    IconX,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    confirmMercadoPagoRedirectFromUrl,
    fansFetch,
    formatApproximateCurrency,
    formatFansMoney,
    resolveStoryGradientCss,
    trackFansPostView,
    useFansDisplayCurrency,
    type FansCreatorSummary,
    type FansCurrencyCode,
    type FansFeedPost,
    type FansLiveRoom,
    type FansUpsellTier,
} from '@/lib/fans-api';
import { CheckoutBottomSheet, type CheckoutTarget } from '@/components/checkout-sheet';
import { AgeGate18Modal, hasConfirmedAge18, setConfirmedAge18 } from '@/components/age-gate-modal';
import { CreatorKindBadge } from '@/components/creator-badge';
import { FansGuestLanding } from '@/components/fans-guest-landing';
import { FansShell } from '@/components/fans-shell';
import { CreatorAvatar, FeedSkeleton } from '@/components/fans-ui';
import { FeedPostCard } from '@/components/feed-post-card';
import { VideosVerticalViewer } from '@/components/videos-viewer';
import {
    CREATOR_STATE_EVENT,
    POST_CREATED_EVENT,
    getCachedCreatorProfile,
    openPublishModal,
    type CreatorQuickProfile,
} from '@/lib/publish-bus';

function SimpleFansFeedContent() {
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
    const [exploreCategory, setExploreCategory] = useState<'all' | 'fitness' | 'beauty' | 'music' | 'cooking' | 'education' | 'ai_virtual' | 'photography' | 'glamour'>('all');
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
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
                setToast(`Respuesta enviada a @${activeStory.creator.handle} por DM.`);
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
            setToast('Voto registrado en historia 24h.');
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

    if (authLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center text-sm" style={{ background: 'var(--bg)', color: 'var(--fg-muted)' }}>
                Cargando SimpleFans…
            </div>
        );
    }

    const feedBody = (
        <>
            <div
                className={
                    viewMode === 'cards'
                        ? 'mx-auto max-w-5xl px-3 sm:px-4 py-4 grid grid-cols-1 xl:grid-cols-[minmax(0,42rem)_280px] xl:items-start xl:justify-center gap-6'
                        : 'mx-auto max-w-2xl px-3 sm:px-0 py-4'
                }
            >
                <div className="min-w-0 w-full max-w-2xl mx-auto xl:mx-0 space-y-4">
                {toast ? (
                    <div
                        className="rounded-2xl border px-4 py-2.5 text-xs font-semibold flex items-center justify-between"
                        style={{ borderColor: 'var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                    >
                        <span className="flex items-center gap-1.5"><IconCheck size={15} /> {toast}</span>
                        <button type="button" onClick={() => setToast(null)}>Cerrar</button>
                    </div>
                ) : null}

                {upsellOffer ? (
                    <div
                        className="rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: '#10B981', background: 'rgba(16,185,129,0.1)' }}
                    >
                        <div>
                            <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                Descuento disponible: {formatApproximateCurrency(upsellOffer.creditApplied, upsellOffer.currency, currency)} a favor
                            </div>
                            <div style={{ color: 'var(--fg-muted)' }}>
                                Suscríbete a <strong>{upsellOffer.tierName}</strong> pagando solo{' '}
                                <strong>{formatApproximateCurrency(upsellOffer.discountedPrice, upsellOffer.currency, currency)}</strong> (antes{' '}
                                {formatApproximateCurrency(upsellOffer.originalPrice, upsellOffer.currency, currency)}).
                            </div>
                        </div>
                        {upsellOffer.creator ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setCheckoutTarget({
                                        kind: 'subscription',
                                        creator: upsellOffer.creator!,
                                        tierId: upsellOffer.tierId,
                                        tierName: upsellOffer.tierName,
                                        amount: upsellOffer.discountedPrice,
                                        currency: upsellOffer.currency,
                                        upgradeFromPostId: upsellOffer.postId,
                                    });
                                    setUpsellOffer(null);
                                }}
                                className="h-8 rounded-full px-3.5 text-xs font-bold text-white bg-emerald-600"
                            >
                                Aprovechar descuento
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => setUpsellOffer(null)}
                                className="text-[11px] font-semibold"
                            >
                                Cerrar
                            </button>
                        )}
                    </div>
                ) : null}

                {/* 24h Interactive Stories Rail */}
                {stories.length > 0 || (user && creatorQuick) ? (
                    <section aria-label="Historias 24 horas" className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                        {user && creatorQuick ? (
                            <button
                                type="button"
                                onClick={() => openPublishModal({ profileId: creatorQuick.id })}
                                className="flex flex-col items-center gap-1 shrink-0 group"
                            >
                                <div className="relative h-16 w-16 rounded-full p-[2.5px] transition group-active:scale-95" style={{ background: 'var(--border)' }}>
                                    <CreatorAvatar src={creatorQuick.avatarUrl} name={creatorQuick.displayName} size="lg" className="h-full! w-full!" />
                                    <span
                                        className="absolute -bottom-0.5 -right-0.5 h-5 w-5 rounded-full border-2 flex items-center justify-center"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)', borderColor: 'var(--surface)' }}
                                    >
                                        <IconPlus size={12} strokeWidth={3} />
                                    </span>
                                </div>
                                <span className="text-[11px] font-medium pt-0.5">Tu historia</span>
                            </button>
                        ) : null}
                        {stories.map((st) => {
                            const isLiveNow = liveRooms.some((r) => r.hostHandle === st.creator.handle || r.coHostHandle === st.creator.handle);
                            const isSeen = seenStoryIds.includes(st.id);
                            return (
                                <button
                                    key={st.id}
                                    type="button"
                                    onClick={() => setActiveStory(st)}
                                    className="flex flex-col items-center gap-1 shrink-0 group relative"
                                >
                                    <div
                                        className="h-16 w-16 rounded-full p-[2.5px] transition group-active:scale-95 relative"
                                        style={{
                                            background: isLiveNow
                                                ? 'linear-gradient(135deg, #F43F5E, #FB7185)'
                                                : isSeen
                                                    ? 'rgba(148,163,184,0.45)'
                                                    : st.creator.isAiProfile
                                                        ? 'linear-gradient(135deg, #7C3AED, #38BDF8)'
                                                        : 'linear-gradient(135deg, #0284C7, #10B981)',
                                        }}
                                    >
                                        <div className="h-full w-full rounded-full overflow-hidden border-2 border-white dark:border-slate-900 bg-slate-900">
                                            {st.creator.avatarUrl ? (
                                                <img src={st.creator.avatarUrl} alt={st.creator.displayName} className="h-full w-full object-cover" />
                                            ) : null}
                                        </div>
                                        {isLiveNow ? (
                                            <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-rose-600 px-2 py-[1px] text-[8px] font-extrabold text-white border border-white dark:border-slate-900">
                                                EN VIVO
                                            </span>
                                        ) : null}
                                    </div>
                                    <span className="text-[11px] font-medium max-w-[68px] truncate pt-0.5">
                                        @{st.creator.handle}
                                    </span>
                                </button>
                            );
                        })}
                    </section>
                ) : null}

                {/* Feed Tabs + acciones en una sola fila; búsqueda y filtros se despliegan a pedido */}
                <section
                    className="rounded-2xl border px-2 py-1.5 space-y-2"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-4 pl-1.5" role="tablist">
                            {([
                                { id: 'for_you', label: 'Para ti' },
                                { id: 'following', label: 'Siguiendo' },
                            ] as const).map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={tab === item.id}
                                    onClick={() => {
                                        if (item.id === 'following' && !user) {
                                            openAuth('login');
                                            return;
                                        }
                                        setTab(item.id);
                                    }}
                                    className="relative h-9 text-sm font-bold transition"
                                    style={{ color: tab === item.id ? 'var(--fg)' : 'var(--fg-muted)' }}
                                >
                                    {item.label}
                                    <span
                                        className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full transition-opacity"
                                        style={{ background: 'var(--accent)', opacity: tab === item.id ? 1 : 0 }}
                                    />
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={() => setSearchOpen((v) => !v)}
                                className="h-9 w-9 rounded-full inline-flex items-center justify-center transition hover:bg-(--bg-subtle)"
                                style={{ color: searchOpen || searchInput ? 'var(--accent-ink)' : 'var(--fg-muted)' }}
                                aria-label="Buscar"
                                aria-expanded={searchOpen}
                            >
                                <IconSearch size={18} />
                            </button>
                            {(() => {
                                const activeFilterCount = (kindFilter !== 'all' ? 1 : 0)
                                    + (laneFilter !== 'all' ? 1 : 0)
                                    + (exploreCategory !== 'all' ? 1 : 0)
                                    + (activeTag ? 1 : 0)
                                    + (onlyVideoPosts ? 1 : 0);
                                return (
                                    <button
                                        type="button"
                                        onClick={() => setFiltersOpen((v) => !v)}
                                        className="relative h-9 w-9 rounded-full inline-flex items-center justify-center transition hover:bg-(--bg-subtle)"
                                        style={{ color: filtersOpen || activeFilterCount > 0 ? 'var(--accent-ink)' : 'var(--fg-muted)' }}
                                        aria-label="Filtros"
                                        aria-expanded={filtersOpen}
                                    >
                                        <IconAdjustmentsHorizontal size={18} />
                                        {activeFilterCount > 0 ? (
                                            <span
                                                className="absolute top-1 right-1 h-3.5 min-w-[14px] px-0.5 rounded-full text-[9px] font-bold inline-flex items-center justify-center"
                                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                            >
                                                {activeFilterCount}
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })()}
                            <button
                                type="button"
                                onClick={() => setViewMode(viewMode === 'cards' ? 'videos' : 'cards')}
                                className="h-9 w-9 rounded-full inline-flex items-center justify-center transition hover:bg-(--bg-subtle)"
                                style={{ color: viewMode === 'videos' ? 'var(--accent-ink)' : 'var(--fg-muted)' }}
                                aria-label={viewMode === 'videos' ? 'Ver como feed' : 'Ver videos en pantalla completa'}
                                title={viewMode === 'videos' ? 'Vista feed' : 'Vista videos'}
                            >
                                {viewMode === 'videos' ? <IconLayoutList size={18} /> : <IconMovie size={18} />}
                            </button>
                        </div>
                    </div>

                    {searchOpen || searchInput ? (
                        <div className="relative fans-fade-in pb-1">
                            <IconSearch size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--fg-muted)' }} />
                            <input
                                type="search"
                                autoFocus={searchOpen && !searchInput}
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder="Buscar @creador, tema o #etiqueta..."
                                className="w-full h-9 rounded-xl border border-(--border) bg-(--bg) pl-8 pr-3 text-xs outline-none"
                            />
                        </div>
                    ) : null}

                    {filtersOpen ? (
                        <div className="pt-2 pb-1 border-t border-(--border) space-y-2.5 fans-fade-in">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    {([
                                        { id: 'all', label: 'Todos', icon: IconSparkles },
                                        { id: 'human', label: 'Solo Reales', icon: IconUsers },
                                        { id: 'ai', label: 'Perfiles IA', icon: IconRobot },
                                    ] as const).map((f) => {
                                        const Icon = f.icon;
                                        const active = kindFilter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setKindFilter(f.id)}
                                                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                                style={{
                                                    borderColor: active ? 'var(--accent)' : 'var(--border)',
                                                    background: active ? 'var(--accent-subtle)' : 'transparent',
                                                    color: active ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                                }}
                                            >
                                                <Icon size={13} /> {f.label}
                                            </button>
                                        );
                                    })}
                                    {activeTag ? (
                                        <button
                                            type="button"
                                            onClick={() => setActiveTag('')}
                                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold"
                                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                        >
                                            #{activeTag} <IconX size={12} />
                                        </button>
                                    ) : null}
                                </div>

                                <div className="flex items-center gap-1 flex-wrap">
                                    {viewMode === 'videos' ? (
                                        <button
                                            type="button"
                                            onClick={() => setOnlyVideoPosts((v) => !v)}
                                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                            style={{
                                                borderColor: onlyVideoPosts ? 'var(--accent)' : 'var(--border)',
                                                background: onlyVideoPosts ? 'var(--accent-subtle)' : 'transparent',
                                                color: onlyVideoPosts ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            Solo videos
                                        </button>
                                    ) : null}
                                    {([
                                        { id: 'all', label: 'Todos' },
                                        { id: 'sfw', label: 'Todo público' },
                                        { id: 'adult_verified', label: '+18' },
                                    ] as const).map((l) => (
                                        <button
                                            key={l.id}
                                            type="button"
                                            onClick={() => {
                                                if (l.id === 'adult_verified' && !hasConfirmedAge18()) {
                                                    setPendingLane('adult_verified');
                                                    setAgeGateOpen(true);
                                                    return;
                                                }
                                                setLaneFilter(l.id);
                                            }}
                                            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition"
                                            style={{
                                                background: laneFilter === l.id ? 'var(--fans-adult-subtle)' : 'transparent',
                                                color: laneFilter === l.id ? 'var(--fans-adult)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            {l.id === 'adult_verified' ? <IconFlame size={12} /> : null}
                                            {l.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                                    {([
                                        { id: 'all', label: 'Todos' },
                                        { id: 'fitness', label: 'Fitness & Salud' },
                                        { id: 'beauty', label: 'Maquillaje' },
                                        { id: 'music', label: 'Música' },
                                        { id: 'cooking', label: 'Cocina' },
                                        { id: 'education', label: 'Educación' },
                                        { id: 'ai_virtual', label: 'Modelos & Estudio IA' },
                                        { id: 'photography', label: 'Fotografía' },
                                        { id: 'glamour', label: 'Editorial +18' },
                                    ] as const).map((cat) => (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() => setExploreCategory(cat.id)}
                                            className="h-7 shrink-0 rounded-full px-2.5 text-[11px] font-semibold border transition"
                                            style={{
                                                borderColor: exploreCategory === cat.id ? 'var(--accent)' : 'var(--border)',
                                                background: exploreCategory === cat.id ? 'var(--accent-subtle)' : 'transparent',
                                                color: exploreCategory === cat.id ? 'var(--accent-ink)' : 'var(--fg-muted)',
                                            }}
                                        >
                                            {cat.label}
                                        </button>
                                    ))}
                                </div>
                                <Link
                                    href="/explorar"
                                    className="h-7 px-2.5 rounded-full border text-[11px] font-bold inline-flex items-center shrink-0"
                                    style={{ borderColor: 'var(--border)', color: 'var(--accent-ink)', background: 'var(--bg)' }}
                                >
                                    Explorar →
                                </Link>
                            </div>
                        </div>
                    ) : null}
                </section>

                {/* Minimal 1-Line Creator Quick Composer Trigger (only for creators; opens Global Modal) */}
                {user && creatorQuick ? (
                    <button
                        type="button"
                        onClick={() => openPublishModal({ profileId: creatorQuick.id })}
                        className="hidden md:flex w-full rounded-2xl border px-3.5 py-2.5 items-center justify-between gap-3 text-left transition hover:opacity-95 cursor-pointer"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <div className="flex items-center gap-2.5 min-w-0">
                            <CreatorAvatar
                                src={creatorQuick.avatarUrl}
                                name={creatorQuick.displayName}
                                size="sm"
                            />
                            <span className="text-xs truncate" style={{ color: 'var(--fg-muted)' }}>
                                ¿Qué quieres compartir con tus fans hoy?
                            </span>
                        </div>
                        <span
                            className="shrink-0 h-8 rounded-full px-3 text-xs font-bold inline-flex items-center gap-1.5"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                        >
                            <IconPhoto size={14} /> Publicar
                        </span>
                    </button>
                ) : null}

                {/* Feed Cards OR Fullscreen Videos Vertical Viewer */}
                {loading ? (
                    <FeedSkeleton count={2} />
                ) : viewMode === 'videos' ? (
                    <VideosVerticalViewer
                        posts={posts}
                        displayCurrency={currency}
                        onOpenCheckout={setCheckoutTarget}
                        onTagClick={(t) => {
                            setActiveTag(t);
                            setViewMode('cards');
                        }}
                    />
                ) : posts.length === 0 ? (
                    !activeTag && !debouncedQuery ? (
                        <div className="space-y-4">
                            <div className="rounded-3xl border p-6 text-center space-y-1.5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <IconUsers size={24} className="mx-auto" style={{ color: 'var(--accent-ink)' }} />
                                <div className="font-bold text-base">
                                    {tab === 'following' ? 'Tu feed personal está vacío' : 'Aún no hay publicaciones aquí'}
                                </div>
                                <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--fg-muted)' }}>
                                    Sigue a algunos creadores y aquí verás lo que publican. ¿Creas contenido? Abre tu perfil en un minuto.
                                </p>
                                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                                    <Link href="/explorar" className="h-9 rounded-full px-4 text-xs font-semibold inline-flex items-center" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                        Explorar creadores
                                    </Link>
                                    <Link href="/studio" className="h-9 rounded-full border border-(--border) px-4 text-xs font-semibold inline-flex items-center">
                                        Crear mi perfil de creador
                                    </Link>
                                </div>
                            </div>
                            <SuggestedCreatorsRail creators={recommendedCreators} currency={currency} onFollow={(id) => void handleFollowRecommended(id)} />
                        </div>
                    ) : (
                    <div
                        className="rounded-3xl border p-8 text-center space-y-3"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <div className="font-bold text-base">No hay publicaciones con este filtro aún</div>
                        <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--fg-muted)' }}>
                            {activeTag || debouncedQuery
                                ? 'Prueba limpiar el filtro de búsqueda o etiqueta.'
                                : 'Prueba con otro filtro o explora creadores.'}
                        </p>
                    </div>
                    )
                ) : (
                    <div className="space-y-5">
                        {posts.map((post, idx) => (
                            <Fragment key={post.id}>
                                <FeedPostCard
                                    post={post}
                                    displayCurrency={currency}
                                    onOpenCheckout={setCheckoutTarget}
                                    onMutated={() => void loadFeed()}
                                    onTagClick={(t) => setActiveTag(t)}
                                />
                                {/* Descubrimiento en móvil/tablet (en escritorio ya está en la barra lateral). */}
                                {idx === Math.min(2, posts.length - 1) && tab === 'for_you' ? (
                                    <SuggestedCreatorsRail
                                        className="xl:hidden"
                                        creators={recommendedCreators}
                                        currency={currency}
                                        onFollow={(id) => void handleFollowRecommended(id)}
                                    />
                                ) : null}
                            </Fragment>
                        ))}
                        {hasMore ? (
                            <div className="flex justify-center pt-1">
                                <button
                                    type="button"
                                    disabled={loadingMore}
                                    onClick={() => void loadMoreFeed()}
                                    className="h-10 rounded-full border px-6 text-xs font-bold transition hover:opacity-85 disabled:opacity-50"
                                    style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg)' }}
                                >
                                    {loadingMore ? 'Cargando más…' : 'Cargar más publicaciones'}
                                </button>
                            </div>
                        ) : null}
                    </div>
                )}
                </div>

                {/* Desktop Right Sidebar */}
                {viewMode === 'cards' ? (
                    user ? (
                        <aside className="hidden xl:block sticky top-20 space-y-4">
                            <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" /> En vivo ahora
                                    </h2>
                                    <Link href="/live" className="text-[11px] font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                        Ver salas →
                                    </Link>
                                </div>
                                {liveRooms.length === 0 ? (
                                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                        Sin transmisiones activas por ahora.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {liveRooms.slice(0, 3).map((room) => (
                                            <Link
                                                key={room.id}
                                                href="/live"
                                                className="block rounded-2xl border p-2.5 transition hover:opacity-90"
                                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                                            >
                                                <div className="flex items-center gap-2">
                                                    <div className="h-9 w-9 rounded-full overflow-hidden bg-slate-900 shrink-0 ring-2 ring-rose-500">
                                                        {room.hostAvatarUrl ? (
                                                            <img src={room.hostAvatarUrl} alt={room.hostDisplayName} className="h-full w-full object-cover" />
                                                        ) : null}
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-xs font-bold truncate">{room.title}</div>
                                                        <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                            @{room.hostHandle} · {room.viewersCount} viendo
                                                        </div>
                                                    </div>
                                                </div>
                                            </Link>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {mySubs.length > 0 ? (
                                <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-xs font-bold uppercase tracking-wider">Tus suscripciones</h2>
                                        <Link href="/actividad?section=subs" className="text-[11px] font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                            Ver todas →
                                        </Link>
                                    </div>
                                    <div className="space-y-2.5">
                                        {mySubs.map((sub) => {
                                            const daysLeft = Math.max(0, Math.ceil((new Date(sub.expiresAt).getTime() - Date.now()) / 86_400_000));
                                            const soon = daysLeft <= 7 && !sub.autoRenew;
                                            return (
                                                <Link key={sub.id} href={`/creador/${sub.creator?.handle ?? ''}`} className="flex items-center gap-2 group">
                                                    <CreatorAvatar src={sub.creator?.avatarUrl} name={sub.creator?.displayName} size="sm" className="h-9 w-9" />
                                                    <div className="min-w-0 flex-1">
                                                        <div className="text-xs font-bold truncate group-hover:underline">{sub.creator?.displayName ?? `@${sub.creator?.handle}`}</div>
                                                        <div className={`text-[11px] truncate ${soon ? 'font-bold text-amber-500' : ''}`} style={soon ? undefined : { color: 'var(--fg-muted)' }}>
                                                            {sub.autoRenew
                                                                ? `Se renueva en ${daysLeft} día${daysLeft === 1 ? '' : 's'}`
                                                                : `Vence en ${daysLeft} día${daysLeft === 1 ? '' : 's'}`}
                                                        </div>
                                                    </div>
                                                    {soon ? (
                                                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}>
                                                            Renovar
                                                        </span>
                                                    ) : null}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : null}

                            {recommendedCreators.length > 0 ? (
                                <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-xs font-bold uppercase tracking-wider">Creadores sugeridos</h2>
                                        <Link href="/explorar" className="text-[11px] font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                                            Explorar →
                                        </Link>
                                    </div>
                                    <div className="space-y-2.5">
                                        {recommendedCreators.slice(0, 5).map((cr) => (
                                            <div key={cr.id} className="flex items-center justify-between gap-2">
                                                <Link href={`/creador/${cr.handle}`} className="flex items-center gap-2 min-w-0 flex-1 group">
                                                    <CreatorAvatar
                                                        src={cr.avatarUrl}
                                                        name={cr.displayName}
                                                        size="sm"
                                                        isAi={cr.isAiProfile}
                                                        className="h-9 w-9"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="text-xs font-bold truncate group-hover:underline">{cr.displayName}</div>
                                                        <div className="text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                                            @{cr.handle}
                                                            {typeof cr.minPriceAmount === 'number'
                                                                ? ` · ${formatApproximateCurrency(cr.minPriceAmount, cr.currency, currency)}`
                                                                : ''}
                                                        </div>
                                                    </div>
                                                </Link>
                                                <button
                                                    type="button"
                                                    onClick={() => void handleFollowRecommended(cr.id)}
                                                    className="h-7 shrink-0 rounded-full border px-2.5 text-[11px] font-bold transition"
                                                    style={{
                                                        borderColor: cr.followingByMe ? 'var(--border)' : 'var(--accent)',
                                                        background: cr.followingByMe ? 'transparent' : 'var(--accent-subtle)',
                                                        color: cr.followingByMe ? 'var(--fg-muted)' : 'var(--accent-ink)',
                                                    }}
                                                >
                                                    {cr.followingByMe ? 'Siguiendo' : 'Seguir'}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ) : null}
                        </aside>
                    ) : (
                        <aside className="hidden xl:block sticky top-20 space-y-4">
                            <div className="rounded-3xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                                <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--accent-ink)' }}>
                                    Desbloquea todo
                                </div>
                                <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                                    Crea tu cuenta gratis en segundos para seguir creadores, ver contenido exclusivo y enviar mensajes privados.
                                </p>
                                <div className="space-y-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => openAuth('register')}
                                        className="w-full h-9 rounded-xl text-xs font-bold transition hover:opacity-90 cursor-pointer"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Crear cuenta gratis
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => openAuth('login')}
                                        className="w-full h-9 rounded-xl border border-(--border) bg-(--bg) text-xs font-semibold transition hover:opacity-85 cursor-pointer"
                                    >
                                        Ya tengo cuenta
                                    </button>
                                </div>
                            </div>
                        </aside>
                    )
                ) : null}
            </div>

            {/* 24h Modern 9:16 Story Modal (Photo, Video, or Create-Mode Gradient + Percentage Poll) */}
            {activeStory ? (() => {
                const mediaItem = activeStory.media[0];
                const mediaSrc = mediaItem?.url || mediaItem?.previewUrl || '';
                const hasMedia = Boolean(mediaSrc);
                const isVideoStory = mediaItem?.mediaType === 'video' && Boolean(mediaItem?.url);
                const currentStoryIdx = stories.findIndex((s) => s.id === activeStory.id);
                const pollTotal = (activeStory.interactive?.options ?? []).reduce(
                    (acc, opt) => acc + (activeStory.pollVoteCounts?.[opt.key] ?? 0),
                    0,
                );
                return (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-4 backdrop-blur-md"
                        onClick={() => setActiveStory(null)}
                    >
                        <div
                            onClick={(e) => e.stopPropagation()}
                            className="relative w-full max-w-sm h-[82vh] max-h-[680px] min-h-[460px] overflow-hidden flex flex-col justify-between rounded-3xl text-white border border-white/15 shadow-2xl"
                            style={{
                                background: hasMedia ? '#020617' : resolveStoryGradientCss(activeStory.interactive?.bgGradient),
                            }}
                        >
                            {/* Media Layer (Video or Photo) */}
                            {hasMedia ? (
                                <>
                                    {isVideoStory ? (
                                        <video
                                            key={mediaSrc}
                                            src={mediaSrc}
                                            autoPlay
                                            loop
                                            muted={storyMuted}
                                            playsInline
                                            className="absolute inset-0 w-full h-full object-cover"
                                        />
                                    ) : (
                                        <img
                                            src={mediaSrc}
                                            alt={activeStory.caption || activeStory.creator.displayName}
                                            className="absolute inset-0 w-full h-full object-cover"
                                        />
                                    )}
                                    <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/85 pointer-events-none" />
                                </>
                            ) : null}

                            {/* Top Progress Bars & Creator Header */}
                            <div className="relative z-20 p-3.5 pt-3 space-y-2.5">
                                <div className="flex gap-1">
                                    {stories.map((st, idx) => {
                                        const pct = idx < currentStoryIdx ? 100 : idx === currentStoryIdx ? storyProgress : 0;
                                        return (
                                            <div key={st.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                                                <div className="h-full bg-white transition-all duration-150" style={{ width: `${pct}%` }} />
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                                        <Link href={`/creador/${activeStory.creator.handle}`} className="flex items-center gap-2 min-w-0">
                                            {activeStory.creator.avatarUrl ? (
                                                <img
                                                    src={activeStory.creator.avatarUrl}
                                                    alt={activeStory.creator.displayName}
                                                    className="h-7 w-7 rounded-full object-cover border border-white/40 shrink-0"
                                                />
                                            ) : null}
                                            <span className="font-bold text-sm truncate">{activeStory.creator.displayName}</span>
                                            <CreatorKindBadge creatorKind={activeStory.creator.creatorKind} compact />
                                        </Link>
                                        {liveRooms.some((r) => r.hostHandle === activeStory.creator.handle || r.coHostHandle === activeStory.creator.handle) ? (
                                            <Link
                                                href="/live"
                                                className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white"
                                            >
                                                <IconLivePhoto size={11} /> Entrar al vivo →
                                            </Link>
                                        ) : null}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {isVideoStory ? (
                                            <button
                                                type="button"
                                                onClick={() => setStoryMuted((m) => !m)}
                                                aria-label={storyMuted ? 'Activar sonido' : 'Silenciar'}
                                                className="h-8 w-8 rounded-full bg-black/35 hover:bg-black/55 flex items-center justify-center backdrop-blur-xs"
                                            >
                                                {storyMuted ? <IconVolumeOff size={15} /> : <IconVolume size={15} />}
                                            </button>
                                        ) : null}
                                        <button
                                            type="button"
                                            onClick={() => setActiveStory(null)}
                                            aria-label="Cerrar historia"
                                            className="h-8 w-8 rounded-full bg-black/35 hover:bg-black/55 text-xs font-bold flex items-center justify-center backdrop-blur-xs"
                                        >
                                            ✕
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Center Layer: Text-only Create Mode + Prev/Next Tap Arrows */}
                            <div className="relative z-10 flex-1 flex items-center justify-center px-6">
                                {!hasMedia && activeStory.caption ? (
                                    <p className="text-xl font-extrabold leading-snug text-center drop-shadow-sm whitespace-pre-line">
                                        {activeStory.caption}
                                    </p>
                                ) : null}
                                {currentStoryIdx > 0 ? (
                                    <button
                                        type="button"
                                        onClick={() => setActiveStory(stories[currentStoryIdx - 1])}
                                        className="absolute left-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/45 hover:bg-black/65 flex items-center justify-center backdrop-blur-xs"
                                        aria-label="Historia anterior"
                                    >
                                        <IconChevronLeft size={18} />
                                    </button>
                                ) : null}
                                {currentStoryIdx < stories.length - 1 ? (
                                    <button
                                        type="button"
                                        onClick={() => setActiveStory(stories[currentStoryIdx + 1])}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-black/45 hover:bg-black/65 flex items-center justify-center backdrop-blur-xs"
                                        aria-label="Siguiente historia"
                                    >
                                        <IconChevronRight size={18} />
                                    </button>
                                ) : null}
                            </div>

                            {/* Bottom Layer: Caption (when media present) + Poll Bars + Reply & Tip */}
                            <div className="relative z-20 p-4 space-y-3">
                                {hasMedia && activeStory.caption ? (
                                    <p className="text-sm font-medium leading-snug drop-shadow-xs">{activeStory.caption}</p>
                                ) : null}
                                {activeStory.interactive?.question && (activeStory.interactive.options?.length ?? 0) > 0 ? (
                                    <div className="rounded-2xl bg-black/40 backdrop-blur-md border border-white/15 p-3 space-y-2">
                                        <div className="text-xs font-bold">{activeStory.interactive.question}</div>
                                        <div className="space-y-1.5">
                                            {(activeStory.interactive.options ?? []).map((opt) => {
                                                const count = activeStory.pollVoteCounts?.[opt.key] ?? 0;
                                                const pct = pollTotal > 0 ? Math.round((count / pollTotal) * 100) : 0;
                                                const voted = activeStory.myStoryVote === opt.key;
                                                return (
                                                    <button
                                                        key={opt.key}
                                                        type="button"
                                                        onClick={() => void handleStoryVote(activeStory.id, opt.key)}
                                                        className="relative w-full overflow-hidden flex items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition border"
                                                        style={{
                                                            borderColor: voted ? 'var(--accent)' : 'rgba(255,255,255,0.2)',
                                                            background: 'rgba(255,255,255,0.1)',
                                                            color: '#FFFFFF',
                                                        }}
                                                    >
                                                        <span
                                                            className="absolute inset-y-0 left-0 transition-all duration-300"
                                                            style={{
                                                                width: `${pct}%`,
                                                                background: voted ? 'rgba(14,165,233,0.55)' : 'rgba(255,255,255,0.18)',
                                                            }}
                                                        />
                                                        <span className="relative z-10 truncate pr-2">{opt.label}</span>
                                                        <span className="relative z-10 shrink-0 text-[11px] font-bold">
                                                            {pollTotal > 0 ? `${pct}% · ` : ''}{count}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : null}

                                <form onSubmit={handleQuickStoryReply} className="flex items-center gap-1.5 pt-1">
                                    <input
                                        type="text"
                                        value={storyReplyDraft}
                                        onChange={(e) => setStoryReplyDraft(e.target.value)}
                                        placeholder={`Responder a @${activeStory.creator.handle}...`}
                                        className="flex-1 h-9 rounded-full bg-white/15 backdrop-blur-xs border border-white/20 px-3 text-xs text-white placeholder:text-white/60 outline-none"
                                    />
                                    <button
                                        type="submit"
                                        className="h-9 w-9 rounded-full bg-white/15 flex items-center justify-center"
                                        aria-label="Enviar respuesta"
                                    >
                                        <IconSend size={15} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (!user) return openAuth('login');
                                            const storyCreator = activeStory.creator;
                                            setActiveStory(null);
                                            setCheckoutTarget({
                                                kind: 'tip',
                                                creator: storyCreator,
                                                amount: 5,
                                                currency: storyCreator.currency,
                                                title: `Propina en historia @${storyCreator.handle}`,
                                            });
                                        }}
                                        className="h-9 px-3 rounded-full text-xs font-bold inline-flex items-center gap-1"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        <IconCoin size={14} /> Aporte
                                    </button>
                                </form>
                            </div>
                        </div>
                    </div>
                );
            })() : null}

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
        </>
    );

    if (!user) {
        return (
            <FansGuestLanding currency={currency} onCurrencyChange={setCurrency} liveRooms={liveRooms} />
        );
    }

    return (
        <FansShell currency={currency} onCurrencyChange={setCurrency}>
            {feedBody}
        </FansShell>
    );
}

type SuggestedCreator = FansCreatorSummary & { minPriceAmount?: number | null };

/** Carrusel horizontal de creadores para descubrir (portada, avatar, precio y seguir). */
function SuggestedCreatorsRail({
    creators,
    currency,
    onFollow,
    title = 'Creadores para ti',
    className = '',
}: {
    creators: SuggestedCreator[];
    currency: FansCurrencyCode;
    onFollow: (creatorId: string) => void;
    title?: string;
    className?: string;
}) {
    // Si ya sigues a todos los sugeridos, el carrusel no aporta nada.
    if (creators.length === 0 || creators.every((c) => c.followingByMe)) return null;
    return (
        <section className={`space-y-2.5 ${className}`} aria-label={title}>
            <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-extrabold tracking-tight">{title}</h2>
                <Link href="/explorar" className="text-xs font-bold hover:underline" style={{ color: 'var(--accent-ink)' }}>
                    Ver todos
                </Link>
            </div>
            <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1">
                {creators.map((cr) => (
                    <div
                        key={cr.id}
                        className="snap-start shrink-0 w-40 rounded-2xl border overflow-hidden"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
                    >
                        <Link href={`/creador/${cr.handle}`} className="block">
                            <div
                                className="h-16 bg-cover bg-center"
                                style={{
                                    backgroundImage: cr.coverUrl
                                        ? `url("${cr.coverUrl}")`
                                        : 'linear-gradient(135deg, var(--accent), #0F172A)',
                                }}
                            />
                            <div className="-mt-6 flex flex-col items-center px-2 text-center">
                                <div className="rounded-full border-[3px]" style={{ borderColor: 'var(--surface)' }}>
                                    <CreatorAvatar src={cr.avatarUrl} name={cr.displayName} size="md" isAi={cr.isAiProfile} />
                                </div>
                                <div className="mt-1 w-full text-xs font-bold truncate">{cr.displayName}</div>
                                <div className="w-full text-[11px] truncate" style={{ color: 'var(--fg-muted)' }}>
                                    {typeof cr.minPriceAmount === 'number'
                                        ? `desde ${formatApproximateCurrency(cr.minPriceAmount, cr.currency, currency)}`
                                        : `@${cr.handle}`}
                                </div>
                            </div>
                        </Link>
                        <div className="p-2 pt-2">
                            <button
                                type="button"
                                onClick={() => onFollow(cr.id)}
                                className="w-full h-8 rounded-full text-[11px] font-bold transition active:scale-95"
                                style={cr.followingByMe
                                    ? { background: 'transparent', color: 'var(--fg-muted)', border: '1px solid var(--border)' }
                                    : { background: 'var(--fans-ink)', color: 'var(--fans-ink-contrast)' }}
                            >
                                {cr.followingByMe ? 'Siguiendo' : 'Seguir'}
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

export default function HomePage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-sm">Cargando SimpleFans…</div>}>
            <SimpleFansFeedContent />
        </Suspense>
    );
}

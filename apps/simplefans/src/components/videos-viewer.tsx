'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
    IconBookmark,
    IconBookmarkFilled,
    IconCoin,
    IconHeart,
    IconHeartFilled,
    IconLock,
    IconMessageCircle,
    IconPlayerPause,
    IconPlayerPlay,
    IconShare3,
    IconUsers,
    IconVolume,
    IconVolumeOff,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    fansFetch,
    formatApproximateCurrency,
    trackFansPostView,
    type FansCurrencyCode,
    type FansFeedPost,
} from '@/lib/fans-api';
import { CreatorKindBadge } from './creator-badge';
import type { CheckoutTarget } from './checkout-sheet';

function VideoSlideCard({
    post,
    displayCurrency,
    muted,
    onToggleMute,
    onOpenCheckout,
    onTagClick,
    liked,
    totalLikes,
    bookmarked,
    onToggleLike,
    onToggleBookmark,
    watermarkLabel,
}: {
    post: FansFeedPost;
    displayCurrency: FansCurrencyCode;
    muted: boolean;
    onToggleMute: () => void;
    onOpenCheckout: (target: CheckoutTarget) => void;
    onTagClick?: (tag: string) => void;
    liked: boolean;
    totalLikes: number;
    bookmarked: boolean;
    onToggleLike: () => void;
    onToggleBookmark: () => void;
    watermarkLabel: string;
}) {
    const { user, openAuth } = useAuth();
    const containerRef = useRef<HTMLElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [isVisible, setIsVisible] = useState(false);
    const [pausedManual, setPausedManual] = useState(false);
    const [progressPct, setProgressPct] = useState(0);
    const [copied, setCopied] = useState(false);
    const [heartBurst, setHeartBurst] = useState(false);

    const media = post.media[0];
    const src = post.isUnlocked ? (media?.url || media?.previewUrl) : media?.previewUrl;

    useEffect(() => {
        const el = containerRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const obs = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                const visibleNow = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.65);
                setIsVisible(visibleNow);
                if (visibleNow) trackFansPostView(post.id);
            },
            { threshold: [0.2, 0.65, 0.9] },
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, []);

    useEffect(() => {
        const vid = videoRef.current;
        if (!vid) return;
        if (isVisible && !pausedManual) {
            void vid.play().catch(() => {});
        } else {
            vid.pause();
        }
    }, [isVisible, pausedManual]);

    function handleDoubleLike() {
        setHeartBurst(true);
        setTimeout(() => setHeartBurst(false), 650);
        if (!liked) onToggleLike();
    }

    async function handleShare() {
        const shareUrl = `${window.location.origin}/creador/${post.creator.handle}?post=${post.id}`;
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // Fallback
        }
    }

    return (
        <section
            ref={containerRef}
            className="relative h-full w-full snap-start shrink-0 overflow-hidden bg-slate-950 text-white flex items-center justify-center select-none"
            onDoubleClick={handleDoubleLike}
        >
            {media?.mediaType === 'video' && post.isUnlocked && src ? (
                <video
                    ref={videoRef}
                    src={src}
                    muted={muted}
                    loop
                    playsInline
                    onClick={() => setPausedManual((p) => !p)}
                    onTimeUpdate={(e) => {
                        const v = e.currentTarget;
                        if (v.duration > 0) setProgressPct(Math.round((v.currentTime / v.duration) * 100));
                    }}
                    className="h-full w-full object-cover cursor-pointer"
                />
            ) : src ? (
                <img
                    src={src}
                    alt={post.caption || post.creator.displayName}
                    className={`h-full w-full object-contain ${!post.isUnlocked ? 'blur-xl scale-105 opacity-70' : ''}`}
                />
            ) : null}

            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30 pointer-events-none" />

            {/* Subtle Anti-Leak Watermark Overlay */}
            {post.isUnlocked && media?.mediaType === 'video' ? (
                <div className="pointer-events-none absolute top-4 left-4 z-10 rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-semibold text-white/75 backdrop-blur-sm">
                    {watermarkLabel}
                </div>
            ) : null}

            {/* Tap Play / Pause Badge for videos */}
            {media?.mediaType === 'video' && post.isUnlocked ? (
                <button
                    type="button"
                    onClick={() => setPausedManual((p) => !p)}
                    className={`absolute z-20 h-14 w-14 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center transition-opacity ${pausedManual ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                    aria-label={pausedManual ? 'Reproducir' : 'Pausar'}
                >
                    {pausedManual ? <IconPlayerPlay size={28} /> : <IconPlayerPause size={28} />}
                </button>
            ) : null}

            {/* Double-tap Heart Burst */}
            {heartBurst ? (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center animate-ping">
                    <IconHeartFilled size={72} className="text-rose-500 drop-shadow-xl" />
                </div>
            ) : null}

            {media?.mediaType === 'video' ? (
                <button
                    type="button"
                    onClick={onToggleMute}
                    className="absolute top-4 right-4 z-20 h-9 w-9 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center border border-white/20"
                    aria-label={muted ? 'Activar sonido' : 'Silenciar'}
                >
                    {muted ? <IconVolumeOff size={17} /> : <IconVolume size={17} />}
                </button>
            ) : null}

            {!post.isUnlocked ? (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center">
                    <div className="h-14 w-14 rounded-full bg-white/15 border border-white/25 flex items-center justify-center mb-3">
                        <IconLock size={26} />
                    </div>
                    <div className="text-sm font-bold mb-1">
                        {post.visibility === 'ppv'
                            ? `Desbloquear por ${formatApproximateCurrency(post.ppvPriceAmount, post.currency, displayCurrency)}`
                            : 'Exclusivo para suscriptores'}
                    </div>
                    {post.visibility === 'ppv' ? (
                        <button
                            type="button"
                            onClick={() => {
                                if (!user) return openAuth('login');
                                onOpenCheckout({
                                    kind: 'ppv_post',
                                    creator: post.creator,
                                    postId: post.id,
                                    amount: post.ppvPriceAmount,
                                    currency: post.currency,
                                    title: post.caption.slice(0, 60),
                                });
                            }}
                            className="mt-2 h-10 rounded-full px-5 text-xs font-bold shadow-lg"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Desbloquear por {formatApproximateCurrency(post.ppvPriceAmount, post.currency, displayCurrency)}
                        </button>
                    ) : (
                        <Link
                            href={`/creador/${post.creator.handle}`}
                            className="mt-2 h-10 inline-flex items-center rounded-full px-5 text-xs font-bold shadow-lg"
                            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                        >
                            Ver suscripciones
                        </Link>
                    )}
                </div>
            ) : null}

            {/* Right Vertical Action Rail */}
            <div className="absolute right-3 bottom-16 z-20 flex flex-col items-center gap-3.5">
                <Link href={`/creador/${post.creator.handle}`} className="relative">
                    <div className="h-11 w-11 rounded-full overflow-hidden border-2 border-white bg-slate-900">
                        {post.creator.avatarUrl ? (
                            <img src={post.creator.avatarUrl} alt={post.creator.displayName} className="h-full w-full object-cover" />
                        ) : null}
                    </div>
                </Link>
                <button type="button" onClick={onToggleLike} className="flex flex-col items-center gap-0.5 text-xs font-bold">
                    <span className="h-10 w-10 rounded-full bg-black/45 flex items-center justify-center">
                        {liked ? <IconHeartFilled size={21} className="text-rose-500" /> : <IconHeart size={21} />}
                    </span>
                    <span>{totalLikes}</span>
                </button>
                <button type="button" onClick={onToggleBookmark} className="flex flex-col items-center gap-0.5 text-xs font-bold">
                    <span className="h-10 w-10 rounded-full bg-black/45 flex items-center justify-center">
                        {bookmarked ? <IconBookmarkFilled size={20} className="text-amber-400" /> : <IconBookmark size={20} />}
                    </span>
                    <span>{bookmarked ? 'Guardado' : 'Guardar'}</span>
                </button>
                <Link href={`/mensajes?creatorId=${post.creator.id}`} className="flex flex-col items-center gap-0.5 text-xs font-bold">
                    <span className="h-10 w-10 rounded-full bg-black/45 flex items-center justify-center">
                        <IconMessageCircle size={20} />
                    </span>
                    <span>Chat</span>
                </Link>
                <button
                    type="button"
                    onClick={() => {
                        if (!user) return openAuth('login');
                        onOpenCheckout({
                            kind: 'tip',
                            creator: post.creator,
                            amount: post.creator.currency === 'CLP' ? 2990 : 5,
                            currency: post.creator.currency,
                            postId: post.goalTargetAmount && post.goalTargetAmount > 0 ? post.id : undefined,
                            title: `Propina para @${post.creator.handle}`,
                        });
                    }}
                    className="flex flex-col items-center gap-0.5 text-xs font-bold"
                >
                    <span className="h-10 w-10 rounded-full bg-sky-500/85 flex items-center justify-center">
                        <IconCoin size={20} />
                    </span>
                    <span>Propina</span>
                </button>
                <button type="button" onClick={() => void handleShare()} className="flex flex-col items-center gap-0.5 text-xs font-bold">
                    <span className="h-9 w-9 rounded-full bg-black/45 flex items-center justify-center">
                        <IconShare3 size={18} />
                    </span>
                    <span className="text-[10px]">{copied ? 'Copiado' : 'Compartir'}</span>
                </button>
            </div>

            {/* Bottom Caption & Tags */}
            <div className="absolute left-4 right-16 bottom-6 z-20 space-y-1.5 text-left">
                <div className="flex items-center gap-2 flex-wrap">
                    <Link href={`/creador/${post.creator.handle}`} className="font-extrabold text-sm">
                        @{post.creator.handle}
                    </Link>
                    <CreatorKindBadge creatorKind={post.creator.creatorKind} verificationStatus={post.creator.verificationStatus} compact />
                    {post.collaborators.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold">
                            <IconUsers size={11} /> Con {post.collaborators.map((c) => `@${c.handle}`).join(', ')}
                        </span>
                    ) : null}
                </div>
                <p className="text-xs text-white/90 line-clamp-2">{post.caption}</p>
                {post.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                        {post.tags.map((t) => (
                            <button
                                key={t}
                                type="button"
                                onClick={() => onTagClick?.(t)}
                                className="text-[11px] font-semibold text-sky-300 hover:underline"
                            >
                                #{t}
                            </button>
                        ))}
                    </div>
                ) : null}
            </div>

            {/* Bottom Video Progress Scrubber */}
            {media?.mediaType === 'video' && post.isUnlocked ? (
                <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20 z-20">
                    <div className="h-full bg-sky-400 transition-all duration-150" style={{ width: `${progressPct}%` }} />
                </div>
            ) : null}
        </section>
    );
}

export function VideosVerticalViewer({
    posts,
    displayCurrency,
    onOpenCheckout,
    onTagClick,
}: {
    posts: FansFeedPost[];
    displayCurrency: FansCurrencyCode;
    onOpenCheckout: (target: CheckoutTarget) => void;
    onTagClick?: (tag: string) => void;
}) {
    const { user, openAuth } = useAuth();
    const [muted, setMuted] = useState(true);
    const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
    const [likeDeltas, setLikeDeltas] = useState<Record<string, number>>({});
    const [bookmarkedIds, setBookmarkedIds] = useState<Record<string, boolean>>({});

    async function toggleLike(post: FansFeedPost) {
        if (!user) return openAuth('login');
        const current = likedIds[post.id] ?? post.likedByMe;
        const next = !current;
        setLikedIds((p) => ({ ...p, [post.id]: next }));
        setLikeDeltas((p) => ({ ...p, [post.id]: (p[post.id] ?? 0) + (next ? 1 : -1) }));
        await fansFetch(`/api/fans/posts/${post.id}/like`, { method: 'POST' });
    }

    async function toggleBookmark(post: FansFeedPost) {
        if (!user) return openAuth('login');
        const current = bookmarkedIds[post.id] ?? Boolean(post.bookmarkedByMe);
        const next = !current;
        setBookmarkedIds((p) => ({ ...p, [post.id]: next }));
        await fansFetch(`/api/fans/posts/${post.id}/bookmark`, { method: 'POST' });
    }

    if (posts.length === 0) {
        return (
            <div className="rounded-3xl border p-8 text-center text-xs" style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}>
                No hay videos ni publicaciones con este filtro.
            </div>
        );
    }

    const watermarkLabel = user ? `SimpleFans · UID ${user.id.slice(0, 8)}` : 'SimpleFans · Vista Protegida';

    return (
        <div className="h-[calc(100vh-11.5rem)] sm:h-[78vh] overflow-y-auto snap-y snap-mandatory no-scrollbar rounded-3xl border border-(--border) bg-slate-950">
            {posts.map((post) => (
                <VideoSlideCard
                    key={post.id}
                    post={post}
                    displayCurrency={displayCurrency}
                    muted={muted}
                    onToggleMute={() => setMuted((m) => !m)}
                    onOpenCheckout={onOpenCheckout}
                    onTagClick={onTagClick}
                    liked={likedIds[post.id] ?? post.likedByMe}
                    totalLikes={post.likesCount + (likeDeltas[post.id] ?? 0)}
                    bookmarked={bookmarkedIds[post.id] ?? Boolean(post.bookmarkedByMe)}
                    onToggleLike={() => void toggleLike(post)}
                    onToggleBookmark={() => void toggleBookmark(post)}
                    watermarkLabel={watermarkLabel}
                />
            ))}
        </div>
    );
}

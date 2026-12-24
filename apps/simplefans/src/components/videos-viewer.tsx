'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
    IconBookmark,
    IconBookmarkFilled,
    IconCheck,
    IconCoin,
    IconHeart,
    IconHeartFilled,
    IconLock,
    IconPlayerPlayFilled,
    IconShare3,
    IconVolume,
    IconVolumeOff,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import {
    convertFansAmount,
    fansFetch,
    formatFansMoney,
    trackFansPostView,
    type FansCurrencyCode,
    type FansFeedPost,
} from '@/lib/fans-api';
import { CreatorAvatar } from './fans-ui';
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
    const isVideo = media?.mediaType === 'video';
    const price = formatFansMoney(convertFansAmount(post.ppvPriceAmount, post.currency, displayCurrency), displayCurrency);
    const actionClass = 'grid justify-items-center gap-1 text-sm font-semibold';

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
        <section ref={containerRef} className="relative flex size-full shrink-0 snap-start items-center justify-center overflow-hidden bg-black text-white select-none" onDoubleClick={handleDoubleLike}>
            {isVideo && post.isUnlocked && src ? (
                <video
                    ref={videoRef}
                    src={src}
                    muted={muted}
                    loop
                    playsInline
                    onClick={() => setPausedManual((paused) => !paused)}
                    onTimeUpdate={(e) => {
                        const video = e.currentTarget;
                        if (video.duration > 0) setProgressPct(Math.round((video.currentTime / video.duration) * 100));
                    }}
                    className="size-full cursor-pointer object-cover"
                />
            ) : src ? <img src={src} alt={post.caption || post.creator.displayName} className={`size-full ${post.isUnlocked ? 'object-contain' : 'scale-110 object-cover opacity-70 blur-xl'}`} /> : null}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />

            {post.isUnlocked && isVideo ? <p className="pointer-events-none absolute top-4 left-5 text-xs text-white/70">{watermarkLabel}</p> : null}
            {isVideo && post.isUnlocked && pausedManual ? <button type="button" onClick={() => setPausedManual(false)} className="simple-round absolute z-20 size-16! bg-white! text-black!" aria-label="Reproducir"><IconPlayerPlayFilled size={26} /></button> : null}
            {heartBurst ? <IconHeartFilled size={88} className="fans-heart-pop pointer-events-none absolute z-30" aria-hidden /> : null}
            {isVideo && post.isUnlocked ? <button type="button" onClick={onToggleMute} className="simple-round absolute top-4 right-4 z-20 bg-white! text-black!" aria-label={muted ? 'Activar sonido' : 'Silenciar'}>{muted ? <IconVolumeOff size={20} /> : <IconVolume size={20} />}</button> : null}

            {!post.isUnlocked ? (
                <div className="absolute inset-x-6 z-10 grid justify-items-center gap-4 text-center">
                    <IconLock size={32} aria-hidden />
                    <p className="text-lg font-semibold">{post.visibility === 'ppv' ? 'Se compra aparte' : 'Solo para suscriptores'}</p>
                    {post.visibility === 'ppv' ? (
                        <button
                            type="button"
                            onClick={() => {
                                if (!user) return openAuth('login');
                                onOpenCheckout({ kind: 'ppv_post', creator: post.creator, postId: post.id, amount: post.ppvPriceAmount, currency: post.currency, title: post.caption.slice(0, 60) });
                            }}
                            className="simple-chip bg-white! text-black!"
                        >
                            Ver por {price}
                        </button>
                    ) : <Link href={`/creador/${post.creator.handle}`} className="simple-chip bg-white! text-black!">Suscribirme</Link>}
                </div>
            ) : null}

            <div className="absolute right-3 bottom-8 z-20 grid justify-items-center gap-3">
                <button type="button" onClick={onToggleLike} aria-pressed={liked} aria-label={liked ? 'Quitar me gusta' : 'Me gusta'} className={actionClass}><span className="simple-round bg-white! text-black!">{liked ? <IconHeartFilled size={20} /> : <IconHeart size={20} />}</span>{totalLikes}</button>
                <button type="button" onClick={onToggleBookmark} aria-pressed={bookmarked} aria-label={bookmarked ? 'Quitar de guardados' : 'Guardar'} className={actionClass}><span className="simple-round bg-white! text-black!">{bookmarked ? <IconBookmarkFilled size={20} /> : <IconBookmark size={20} />}</span></button>
                <button
                    type="button"
                    aria-label="Dar una propina"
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
                    className="simple-round bg-(--app-color)! text-black!"
                >
                    <IconCoin size={20} />
                </button>
                <button type="button" onClick={() => void handleShare()} aria-label={copied ? 'Enlace copiado' : 'Compartir'} className="simple-round bg-white! text-black!">{copied ? <IconCheck size={20} /> : <IconShare3 size={20} />}</button>
            </div>

            <div className="absolute right-20 bottom-8 left-5 z-20 grid gap-2">
                <Link href={`/creador/${post.creator.handle}`} className="flex items-center gap-3 font-semibold"><CreatorAvatar src={post.creator.avatarUrl} name={post.creator.displayName} /> {post.creator.displayName}</Link>
                {post.collaborators.length > 0 ? <p className="text-sm">Con {post.collaborators.map((person) => `@${person.handle}`).join(', ')}</p> : null}
                <p className="line-clamp-2">{post.caption}</p>
                {post.tags.length > 0 && onTagClick ? <div className="flex flex-wrap gap-x-3">{post.tags.slice(0, 3).map((tag) => <button key={tag} type="button" onClick={() => onTagClick(tag)} className="text-sm text-white/80">#{tag}</button>)}</div> : null}
            </div>

            {isVideo && post.isUnlocked ? <progress className="simple-progress absolute inset-x-0 bottom-0 z-20 h-1! rounded-none! bg-white/25! [&::-webkit-progress-bar]:bg-transparent! [&::-webkit-progress-value]:bg-white!" max={100} value={progressPct} aria-label="Avance del video" /> : null}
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
            <p className="text-(--fg-muted)">Todavía no hay videos aquí.</p>
        );
    }

    const watermarkLabel = user ? `SimpleFans ${user.id.slice(0, 8)}` : 'SimpleFans';

    return (
        <div className="no-scrollbar h-[calc(100dvh-13rem)] snap-y snap-mandatory overflow-y-auto rounded-[2.25rem] bg-black sm:mx-auto sm:h-[80dvh] sm:max-w-md">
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

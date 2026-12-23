'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
    IconBookmark,
    IconInfoCircle,
    IconBookmarkFilled,
    IconCalendar,
    IconChevronLeft,
    IconChevronRight,
    IconCoin,
    IconDots,
    IconFlag,
    IconFlame,
    IconHeart,
    IconHeartFilled,
    IconLock,
    IconMessageCircle,
    IconPhoto,
    IconSend,
    IconShare3,
    IconSparkles,
    IconUsers,
} from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { getCachedCreatorProfile } from '@/lib/publish-bus';
import {
    fansFetch,
    formatApproximateCurrency,
    trackFansPostView,
    type FansCurrencyCode,
    type FansFeedPost,
} from '@/lib/fans-api';
import { AiDisclosureBanner, CreatorTrustMarks } from './creator-badge';
import type { CheckoutTarget } from './checkout-sheet';
import { CreatorAvatar } from './fans-ui';

const POST_REPORT_REASONS = [
    { id: 'minor_safety', label: 'Posible menor de edad' },
    { id: 'non_consensual', label: 'Sin consentimiento de quien aparece' },
    { id: 'impersonation', label: 'Suplantación de identidad' },
    { id: 'undisclosed_ai', label: 'IA oculta / afirma ser real' },
    { id: 'fraud_catfishing', label: 'Engaño o estafa' },
    { id: 'copyright', label: 'Contenido robado' },
] as const;

export function FeedPostCard({
    post,
    displayCurrency,
    onOpenCheckout,
    onMutated,
    onTagClick,
}: {
    post: FansFeedPost;
    displayCurrency: FansCurrencyCode;
    onOpenCheckout: (target: CheckoutTarget) => void;
    onMutated: () => void;
    onTagClick?: (tag: string) => void;
}) {
    const { user, openAuth } = useAuth();
    const [liked, setLiked] = useState(post.likedByMe);
    const [likesCount, setLikesCount] = useState(post.likesCount);
    const [bookmarked, setBookmarked] = useState(Boolean(post.bookmarkedByMe));
    const [heartBurst, setHeartBurst] = useState(false);
    const [copied, setCopied] = useState(false);
    const [following, setFollowing] = useState(Boolean(post.creator.followingByMe));
    // Si ya lo seguías al cargar, no mostramos el botón; si lo sigues aquí, se ve "Siguiendo".
    const [followedHere, setFollowedHere] = useState(false);
    // En tus propias publicaciones no tiene sentido «Seguir».
    const isOwnPost = Boolean(post.creator.isOwner) || getCachedCreatorProfile()?.id === post.creator.id;
    const [aiInfoOpen, setAiInfoOpen] = useState(false);
    const [commentsOpen, setCommentsOpen] = useState(false);
    const [comments, setComments] = useState(post.recentComments);
    const [commentDraft, setCommentDraft] = useState('');
    const [replyTo, setReplyTo] = useState<{ id: string; authorName: string } | null>(null);
    const [reporting, setReporting] = useState(false);
    const [reportNotice, setReportNotice] = useState<string | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [failedMediaSrc, setFailedMediaSrc] = useState<string | null>(null);
    const [slideIdx, setSlideIdx] = useState(0);
    const [videoHovered, setVideoHovered] = useState(false);
    const [pollCounts, setPollCounts] = useState<Record<string, number>>(post.pollVoteCounts ?? {});
    const [myVote, setMyVote] = useState<string | null>(post.myStoryVote ?? null);
    const cardRef = useRef<HTMLElement | null>(null);
    const hoverVideoRef = useRef<HTMLVideoElement | null>(null);

    useEffect(() => {
        const el = cardRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const obs = new IntersectionObserver(
            (entries) => {
                if (entries[0]?.isIntersecting) {
                    trackFansPostView(post.id);
                    obs.disconnect();
                }
            },
            { threshold: 0.4 },
        );
        obs.observe(el);
        return () => obs.disconnect();
    }, [post.id]);

    const mediaList = post.media;
    const media = mediaList[slideIdx] ?? mediaList[0];
    const isSlideFreePreview = Boolean(!post.isUnlocked && media?.isFreePreview);
    const canSeeSlide = Boolean(post.isUnlocked || isSlideFreePreview);
    const hasAnyFreePreview = !post.isUnlocked && mediaList.some((m) => m.isFreePreview);
    const freePreviewCount = mediaList.filter((m) => m.isFreePreview).length;
    const lockedRemaining = Math.max(1, mediaList.length - freePreviewCount);
    const activeSrc = canSeeSlide ? (media?.url || media?.previewUrl) : media?.previewUrl;
    const isScheduledFuture = Boolean(post.scheduledFor && new Date(post.scheduledFor).getTime() > Date.now());
    const goalTarget = post.goalTargetAmount ?? 0;
    const goalRaised = post.goalRaisedAmount ?? 0;
    const goalPct = goalTarget > 0 ? Math.min(100, Math.round((goalRaised / goalTarget) * 100)) : 0;

    async function handleLike() {
        if (!user) return openAuth('login');
        const next = !liked;
        setLiked(next);
        setLikesCount((c) => Math.max(0, c + (next ? 1 : -1)));
        await fansFetch(`/api/fans/posts/${post.id}/like`, { method: 'POST' });
    }

    function handleDoubleTapLike() {
        setHeartBurst(true);
        setTimeout(() => setHeartBurst(false), 650);
        if (!liked) {
            void handleLike();
        }
    }

    async function handleBookmark() {
        if (!user) return openAuth('login');
        const next = !bookmarked;
        setBookmarked(next);
        await fansFetch(`/api/fans/posts/${post.id}/bookmark`, { method: 'POST' });
    }

    async function handleShare() {
        const shareUrl = `${window.location.origin}/creador/${post.creator.handle}?post=${post.id}`;
        try {
            await navigator.clipboard.writeText(shareUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // Clipboard fallback ignored
        }
    }

    async function handleFollow() {
        if (!user) return openAuth('login');
        const res = await fansFetch<{ following: boolean }>(`/api/fans/follow/${post.creator.id}`, { method: 'POST' });
        if (res.ok) setFollowing(res.following);
    }

    async function handlePollVote(optionKey: string) {
        if (!user) return openAuth('login');
        const prevVote = myVote;
        const nextCounts = { ...pollCounts };
        if (prevVote && nextCounts[prevVote]) nextCounts[prevVote] = Math.max(0, nextCounts[prevVote] - 1);
        nextCounts[optionKey] = (nextCounts[optionKey] ?? 0) + 1;
        setMyVote(optionKey);
        setPollCounts(nextCounts);
        await fansFetch(`/api/fans/posts/${post.id}/story-vote`, {
            method: 'POST',
            body: JSON.stringify({ optionKey }),
        });
    }

    async function handleAddComment(e: React.FormEvent) {
        e.preventDefault();
        if (!user) return openAuth('login');
        if (!commentDraft.trim()) return;
        const res = await fansFetch<{
            comment: {
                id: string;
                parentCommentId?: string | null;
                authorName: string;
                body: string;
                likesCount?: number;
                likedByMe?: boolean;
                createdAt: string;
            };
        }>(
            `/api/fans/posts/${post.id}/comments`,
            {
                method: 'POST',
                body: JSON.stringify({
                    body: commentDraft.trim(),
                    ...(replyTo ? { parentCommentId: replyTo.id } : {}),
                }),
            },
        );
        if (res.ok && res.comment) {
            setComments((prev) => [
                {
                    ...res.comment,
                    parentCommentId: res.comment.parentCommentId ?? replyTo?.id ?? null,
                    likesCount: res.comment.likesCount ?? 0,
                    likedByMe: Boolean(res.comment.likedByMe),
                },
                ...prev,
            ]);
            setCommentDraft('');
            setReplyTo(null);
        }
    }

    async function handleLikeComment(commentId: string) {
        if (!user) return openAuth('login');
        setComments((prev) =>
            prev.map((cm) => {
                if (cm.id !== commentId) return cm;
                const nextLiked = !cm.likedByMe;
                return {
                    ...cm,
                    likedByMe: nextLiked,
                    likesCount: Math.max(0, (cm.likesCount ?? 0) + (nextLiked ? 1 : -1)),
                };
            }),
        );
        await fansFetch<{ liked: boolean }>(`/api/fans/comments/${commentId}/like`, { method: 'POST' });
    }

    async function handleReport(reason: (typeof POST_REPORT_REASONS)[number]['id']) {
        setMenuOpen(false);
        if (!user) return openAuth('login');
        setReporting(true);
        const res = await fansFetch('/api/fans/reports', {
            method: 'POST',
            body: JSON.stringify({
                targetProfileId: post.creator.id,
                targetPostId: post.id,
                reason,
                details: 'Reporte enviado desde el feed.',
            }),
        });
        setReporting(false);
        if (res.ok) {
            setReportNotice('Gracias. Nuestro equipo revisará esta publicación.');
            setTimeout(() => setReportNotice(null), 3500);
        }
    }

    function triggerUnlock() {
        if (!user) return openAuth('login');
        if (post.visibility === 'ppv' && post.ppvPriceAmount > 0) {
            onOpenCheckout({
                kind: 'ppv_post',
                creator: post.creator,
                postId: post.id,
                amount: post.ppvPriceAmount,
                currency: post.currency,
                title: post.caption.slice(0, 70) || 'Publicación PPV',
            });
            return;
        }
        onOpenCheckout({
            kind: 'tip',
            creator: post.creator,
            amount: 5,
            currency: post.creator.currency,
            title: 'Aporte rápido / Desbloquear acceso',
        });
    }

    return (
        <article
            ref={cardRef}
            className="rounded-3xl border overflow-hidden shadow-sm transition"
            style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-2.5 p-3.5">
                <Link href={`/creador/${post.creator.handle}`} className="flex items-center gap-2.5 min-w-0">
                    <CreatorAvatar
                        src={post.creator.avatarUrl}
                        name={post.creator.displayName}
                        size="md"
                        isAi={post.creator.isAiProfile}
                        className="h-11 w-11 border border-(--border)"
                    />
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-sm truncate">{post.creator.displayName}</span>
                            <CreatorTrustMarks
                                creatorKind={post.creator.creatorKind}
                                verificationStatus={post.creator.verificationStatus}
                                lane={post.contentLane}
                                size="sm"
                            />
                        </div>
                        <div className="text-xs flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--fg-muted)' }}>
                            <span>@{post.creator.handle}</span>
                            {post.postType === 'reel' || post.postType === 'video' ? <span className="font-semibold">· Video</span> : null}
                            {post.isPinned ? <span className="font-semibold" style={{ color: 'var(--accent-ink)' }}>· Fijado</span> : null}
                            {isScheduledFuture && post.scheduledFor ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 text-amber-600 px-2 py-0.5 text-[10px] font-bold">
                                    <IconCalendar size={11} /> Programado {new Date(post.scheduledFor).toLocaleDateString('es-CL')}
                                </span>
                            ) : null}
                        </div>
                    </div>
                </Link>

                <div className="flex items-center gap-1.5 shrink-0">
                    {!isOwnPost && (!following || followedHere) ? (
                        <button
                            type="button"
                            onClick={() => {
                                setFollowedHere(true);
                                void handleFollow();
                            }}
                            className="h-8 rounded-full px-2 text-xs font-bold transition hover:opacity-80"
                            style={{ color: following ? 'var(--fg-muted)' : 'var(--accent-ink)' }}
                        >
                            {following ? 'Siguiendo' : 'Seguir'}
                        </button>
                    ) : null}
                    <div className="relative">
                        <button
                            type="button"
                            disabled={reporting}
                            onClick={() => setMenuOpen((o) => !o)}
                            aria-label="Más opciones"
                            aria-expanded={menuOpen}
                            className="h-8 w-8 rounded-full flex items-center justify-center transition hover:bg-(--bg-subtle)"
                            style={{ color: 'var(--fg-muted)' }}
                        >
                            <IconDots size={17} />
                        </button>
                        {menuOpen ? (
                            <>
                                <button
                                    type="button"
                                    aria-label="Cerrar menú"
                                    className="fixed inset-0 z-30 cursor-default"
                                    onClick={() => setMenuOpen(false)}
                                />
                                <div className="absolute right-0 mt-1.5 w-60 rounded-2xl border border-(--border) bg-(--surface) p-1.5 shadow-xl z-40 text-xs">
                                    <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--fg-muted)' }}>
                                        Reportar publicación
                                    </div>
                                    {POST_REPORT_REASONS.map((r) => (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => void handleReport(r.id)}
                                            className={`w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left font-medium hover:bg-(--bg-subtle) ${r.id === 'minor_safety' ? 'text-rose-500' : ''}`}
                                        >
                                            <IconFlag size={13} className="shrink-0" />
                                            {r.label}
                                        </button>
                                    ))}
                                </div>
                            </>
                        ) : null}
                    </div>
                </div>
            </div>

            {/* AI Transparency Banner whenever AI */}
            {post.creator.isAiProfile ? (
                <div className="px-3.5 pb-2.5">
                    {aiInfoOpen ? (
                        <button type="button" onClick={() => setAiInfoOpen(false)} className="block w-full text-left fans-fade-in">
                            <AiDisclosureBanner text={post.creator.aiDisclosureText} compact />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => setAiInfoOpen(true)}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{ background: 'var(--fans-ai-subtle)', color: 'var(--fans-ai)' }}
                        >
                            <IconInfoCircle size={12} /> Contenido generado con IA · ver aviso
                        </button>
                    )}
                </div>
            ) : null}

            {/* Collaborators Strip with Stacked Avatars */}
            {post.collaborators.length > 0 ? (
                <div className="px-3.5 pb-2.5 flex items-center gap-2 flex-wrap text-xs">
                    <div className="flex -space-x-2 shrink-0">
                        <CreatorAvatar
                            src={post.creator.avatarUrl}
                            name={post.creator.displayName}
                            size="xs"
                            className="h-6! w-6! border border-white dark:border-slate-900"
                        />
                        {post.collaborators.map((col) => (
                            <CreatorAvatar
                                key={col.id}
                                src={col.avatarUrl}
                                name={col.displayName}
                                size="xs"
                                className="h-6! w-6! border border-white dark:border-slate-900"
                            />
                        ))}
                    </div>
                    <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent-ink)' }}
                    >
                        <IconUsers size={13} /> Con
                    </span>
                    {post.collaborators.map((col) => (
                        <Link
                            key={col.id}
                            href={`/creador/${col.handle}`}
                            className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 hover:opacity-80"
                            style={{ borderColor: 'var(--border)' }}
                        >
                            @{col.handle}
                        </Link>
                    ))}
                </div>
            ) : null}

            {/* Media Viewport (Carousel / 9:16 Video / 4:5 editorial) */}
            {media ? (
                <div
                    className={`relative w-full overflow-hidden bg-slate-950 ${post.postType === 'reel' || post.postType === 'video' ? 'aspect-[4/5] sm:aspect-[9/12]' : 'aspect-[4/5]'}`}
                    onDoubleClick={handleDoubleTapLike}
                >
                    {media.mediaType === 'video' && post.isUnlocked && activeSrc ? (
                        <div
                            className="relative h-full w-full"
                            onMouseEnter={() => {
                                const vid = hoverVideoRef.current;
                                if (vid && vid.paused) {
                                    setVideoHovered(true);
                                    vid.muted = true;
                                    void vid.play().catch(() => {});
                                }
                            }}
                            onMouseLeave={() => {
                                const vid = hoverVideoRef.current;
                                if (videoHovered && vid) {
                                    vid.pause();
                                    vid.currentTime = 0;
                                    vid.muted = false;
                                    setVideoHovered(false);
                                }
                            }}
                        >
                            <video
                                ref={hoverVideoRef}
                                src={activeSrc}
                                controls
                                playsInline
                                className="h-full w-full object-cover"
                            />
                            <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-full bg-black/50 px-2.5 py-0.5 text-[10px] font-semibold text-white/85 backdrop-blur-sm">
                                {videoHovered ? 'Vista previa silenciosa' : `SimpleFans · ${user ? `UID ${user.id.slice(0, 8)}` : 'Protegido'}`}
                            </span>
                        </div>
                    ) : media.mediaType === 'audio' && post.isUnlocked && activeSrc ? (
                        <div className="h-full w-full flex flex-col items-center justify-center p-6 text-white bg-gradient-to-br from-zinc-900 to-neutral-950">
                            <p className="text-sm font-bold mb-1">Audio exclusivo</p>
                            <p className="text-[10px] text-white/60 mb-3">
                                SimpleFans · {user ? `UID ${user.id.slice(0, 8)}` : 'Protegido'}
                            </p>
                            <audio src={activeSrc} controls className="w-full max-w-xs" />
                        </div>
                    ) : activeSrc && failedMediaSrc !== activeSrc ? (
                        <img
                            src={activeSrc}
                            alt=""
                            aria-label={post.caption || post.creator.displayName}
                            onError={() => setFailedMediaSrc(activeSrc)}
                            className={`h-full w-full object-cover transition duration-300 ${!canSeeSlide ? 'scale-105 blur-xl opacity-75' : ''}`}
                        />
                    ) : activeSrc ? (
                        // La imagen no cargó: bloque neutro en vez del texto alternativo del navegador.
                        <div className="h-full w-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-800 to-zinc-950 text-white/55">
                            <IconPhoto size={30} />
                            {canSeeSlide ? <span className="text-xs font-semibold">No pudimos cargar esta imagen</span> : null}
                        </div>
                    ) : null}

                    {heartBurst ? (
                        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center animate-ping">
                            <IconHeartFilled size={74} className="text-rose-500 drop-shadow-2xl" />
                        </div>
                    ) : null}

                    {/* Free Teaser Slide Pill + Unlock Bar */}
                    {isSlideFreePreview ? (
                        <>
                            <span className="pointer-events-none absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2.5 py-1 text-[10px] font-extrabold text-white shadow">
                                <IconSparkles size={11} /> Adelanto gratis {slideIdx + 1}/{mediaList.length}
                            </span>
                            <div className="absolute inset-x-3 bottom-8 z-20 flex items-center justify-between gap-2 rounded-2xl bg-slate-950/75 px-3 py-2 text-white backdrop-blur-md border border-white/15">
                                <div className="text-[11px] leading-tight">
                                    <span className="font-bold">Foto {slideIdx + 1} liberada · </span>
                                    <span className="text-white/80">
                                        {lockedRemaining === 1 ? 'queda 1 bloqueada' : `quedan ${lockedRemaining} bloqueadas`}
                                    </span>
                                </div>
                                {post.visibility === 'ppv' ? (
                                    <button
                                        type="button"
                                        onClick={triggerUnlock}
                                        className="h-7 shrink-0 rounded-full px-3 text-[11px] font-bold shadow"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Desbloquear {formatApproximateCurrency(post.ppvPriceAmount, post.currency, displayCurrency)}
                                    </button>
                                ) : (
                                    <Link
                                        href={`/creador/${post.creator.handle}?ver=planes`}
                                        className="inline-flex h-7 shrink-0 items-center rounded-full px-3 text-[11px] font-bold shadow"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Unirme para ver todo
                                    </Link>
                                )}
                            </div>
                        </>
                    ) : null}

                    {/* Carousel Navigation */}
                    {mediaList.length > 1 && (post.isUnlocked || hasAnyFreePreview) ? (
                        <>
                            <span className="absolute top-3 right-3 z-20 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                                {slideIdx + 1} / {mediaList.length}
                            </span>
                            {slideIdx > 0 ? (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setSlideIdx((i) => Math.max(0, i - 1)); }}
                                    className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-black/55 text-white flex items-center justify-center"
                                    aria-label="Imagen anterior"
                                >
                                    <IconChevronLeft size={18} />
                                </button>
                            ) : null}
                            {slideIdx < mediaList.length - 1 ? (
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); setSlideIdx((i) => Math.min(mediaList.length - 1, i + 1)); }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-black/55 text-white flex items-center justify-center"
                                    aria-label="Siguiente imagen"
                                >
                                    <IconChevronRight size={18} />
                                </button>
                            ) : null}
                            <div className="absolute bottom-3 inset-x-0 z-20 flex justify-center gap-1.5">
                                {mediaList.map((m, idx) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setSlideIdx(idx)}
                                        aria-label={`Slide ${idx + 1}`}
                                        className={`h-1.5 rounded-full transition-all ${idx === slideIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/45'}`}
                                    />
                                ))}
                            </div>
                        </>
                    ) : null}

                    {/* Locked PPV / Subscribers Overlay */}
                    {!canSeeSlide ? (() => {
                        const imgCount = mediaList.filter((m) => m.mediaType === 'image').length;
                        const vidCount = mediaList.filter((m) => m.mediaType === 'video').length;
                        const audCount = mediaList.filter((m) => m.mediaType === 'audio').length;
                        const videoSeconds = mediaList
                            .filter((m) => m.mediaType === 'video')
                            .reduce((acc, m) => acc + Math.max(0, m.durationSeconds ?? 0), 0);
                        const videoDuration = videoSeconds > 0
                            ? `${Math.floor(videoSeconds / 60)}:${String(Math.round(videoSeconds % 60)).padStart(2, '0')}`
                            : null;
                        const entryPrice = post.entryTierPriceAmount
                            ? formatApproximateCurrency(
                                post.entryTierPriceAmount,
                                (post.entryTierCurrency as FansCurrencyCode) || post.currency,
                                displayCurrency,
                            )
                            : null;
                        const summaryParts = [
                            imgCount > 0 ? `${imgCount} ${imgCount === 1 ? 'foto' : 'fotos'}` : null,
                            vidCount > 0 ? `${vidCount} ${vidCount === 1 ? 'video' : 'videos'}${videoDuration ? ` (${videoDuration})` : ''}` : null,
                            audCount > 0 ? `${audCount} ${audCount === 1 ? 'audio' : 'audios'}` : null,
                        ].filter(Boolean);
                        return (
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center bg-gradient-to-t from-black/85 via-black/60 to-black/35 text-white backdrop-blur-sm">
                                <div className="h-14 w-14 rounded-full flex items-center justify-center mb-3 bg-white/15 border border-white/25 shadow-lg">
                                    <IconLock size={24} />
                                </div>
                                {summaryParts.length > 0 ? (
                                    <span className="mb-2 inline-flex items-center rounded-full bg-black/50 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white/90">
                                        {summaryParts.join(' · ')}
                                    </span>
                                ) : null}
                                <div className="text-sm font-bold mb-1">
                                    {post.visibility === 'ppv'
                                        ? `Contenido pago · ${formatApproximateCurrency(post.ppvPriceAmount, post.currency, displayCurrency)}`
                                        : `Exclusivo para suscriptores${post.minTierName ? ` (${post.minTierName})` : ''}`}
                                </div>
                                <p className="text-xs text-white/80 max-w-xs mb-4">
                                    {post.visibility === 'ppv'
                                        ? `Acceso permanente tras el pago${post.unlocksCount > 0 ? ` · ${post.unlocksCount} ya lo desbloquearon` : ''}.`
                                        : `Incluido en la suscripción de ${post.creator.displayName}, junto a todo su contenido exclusivo.`}
                                </p>
                                {post.visibility === 'ppv' ? (
                                    <button
                                        type="button"
                                        onClick={triggerUnlock}
                                        className="h-10 rounded-full px-5 font-bold text-xs sm:text-sm shadow-lg transition active:scale-95 cursor-pointer"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        Desbloquear por {formatApproximateCurrency(post.ppvPriceAmount, post.currency, displayCurrency)}
                                    </button>
                                ) : (
                                    <Link
                                        href={`/creador/${post.creator.handle}?ver=planes`}
                                        className="inline-flex h-10 items-center rounded-full px-5 font-bold text-xs sm:text-sm shadow-lg transition hover:opacity-90"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        {entryPrice ? `Suscribirme desde ${entryPrice}/mes` : 'Ver planes de suscripción'}
                                    </Link>
                                )}
                            </div>
                        );
                    })() : null}
                </div>
            ) : null}

            {/* Action Dock */}
            <div className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={handleLike}
                            className="inline-flex items-center gap-1 text-sm font-semibold transition active:scale-95"
                            style={{ color: liked ? '#F43F5E' : 'var(--fg)' }}
                        >
                            <span key={liked ? 'on' : 'off'} className={`inline-flex ${liked ? 'fans-heart-pop' : ''}`}>{liked ? <IconHeartFilled size={21} /> : <IconHeart size={21} />}</span>
                            <span>{likesCount}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setCommentsOpen((v) => !v)}
                            className="inline-flex items-center gap-1 text-sm font-semibold"
                        >
                            <IconMessageCircle size={20} />
                            <span>{post.commentsCount + Math.max(0, comments.length - post.recentComments.length)}</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleBookmark()}
                            className="inline-flex items-center transition active:scale-95"
                            style={{ color: bookmarked ? '#F59E0B' : 'var(--fg)' }}
                            aria-label="Guardar publicación"
                            title="Guardar en Mi actividad"
                        >
                            {bookmarked ? <IconBookmarkFilled size={20} /> : <IconBookmark size={20} />}
                        </button>
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => void handleShare()}
                            className="h-9 min-w-9 px-2 rounded-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold transition hover:bg-(--bg-subtle)"
                            style={{ color: copied ? 'var(--accent-ink)' : 'var(--fg-muted)' }}
                            aria-label="Copiar enlace"
                            title="Copiar enlace"
                        >
                            <IconShare3 size={18} />{copied ? 'Copiado' : null}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                if (!user) return openAuth('login');
                                onOpenCheckout({
                                    kind: 'tip',
                                    creator: post.creator,
                                    amount: 5,
                                    currency: post.creator.currency,
                                    postId: goalTarget > 0 ? post.id : undefined,
                                    title: `Propina en post de @${post.creator.handle}`,
                                });
                            }}
                            className="h-9 w-9 rounded-full inline-flex items-center justify-center transition hover:opacity-85"
                            style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                            aria-label="Enviar propina"
                            title="Enviar propina"
                        >
                            <IconCoin size={18} />
                        </button>
                    </div>
                </div>

                {goalTarget > 0 && post.goalTitle ? (
                    <div className="rounded-2xl border p-2.5 space-y-1.5" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold flex items-center gap-1" style={{ color: 'var(--accent-ink)' }}>
                                <IconFlame size={13} /> {post.goalTitle}
                            </span>
                            <span className="font-extrabold">
                                {formatApproximateCurrency(goalRaised, post.currency, displayCurrency)} / {formatApproximateCurrency(goalTarget, post.currency, displayCurrency)} ({goalPct}%)
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full overflow-hidden bg-black/10 dark:bg-white/10">
                                <div className="h-full rounded-full transition-all" style={{ width: `${goalPct}%`, background: 'var(--accent)' }} />
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    if (!user) return openAuth('login');
                                    onOpenCheckout({
                                        kind: 'tip',
                                        creator: post.creator,
                                        postId: post.id,
                                        amount: post.creator.currency === 'CLP' ? 5000 : 10,
                                        currency: post.creator.currency,
                                        title: post.goalTitle || 'Aporte a meta colectiva',
                                    });
                                }}
                                className="h-6 rounded-full px-2.5 text-[10px] font-bold shrink-0"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                            >
                                Aportar a meta
                            </button>
                        </div>
                    </div>
                ) : null}

                <p className="text-sm leading-relaxed whitespace-pre-line">
                    <Link href={`/creador/${post.creator.handle}`} className="font-bold mr-1.5">
                        @{post.creator.handle}
                    </Link>
                    {post.caption}
                </p>

                {post.interactive?.question && (post.interactive.options?.length ?? 0) > 0 ? (() => {
                    const opts = post.interactive?.options ?? [];
                    const totalVotes = opts.reduce((sum, o) => sum + (pollCounts[o.key] ?? 0), 0);
                    return (
                        <div className="rounded-2xl border p-3 space-y-2" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="text-xs font-bold">{post.interactive?.question}</div>
                            <div className="space-y-1.5">
                                {opts.map((opt) => {
                                    const count = pollCounts[opt.key] ?? 0;
                                    const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                                    const voted = myVote === opt.key;
                                    return (
                                        <button
                                            key={opt.key}
                                            type="button"
                                            onClick={() => void handlePollVote(opt.key)}
                                            className="relative w-full overflow-hidden rounded-xl border px-3 py-2 flex items-center justify-between text-xs font-semibold transition"
                                            style={{
                                                borderColor: voted ? 'var(--accent)' : 'var(--border)',
                                                background: 'var(--surface)',
                                            }}
                                        >
                                            <span
                                                className="absolute inset-y-0 left-0 transition-all duration-300"
                                                style={{
                                                    width: `${pct}%`,
                                                    background: voted ? 'var(--accent-soft)' : 'rgba(148,163,184,0.16)',
                                                }}
                                            />
                                            <span className="relative z-10 truncate pr-2" style={{ color: voted ? 'var(--accent-ink)' : 'var(--fg)' }}>
                                                {opt.label}
                                            </span>
                                            <span className="relative z-10 shrink-0 text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>
                                                {totalVotes > 0 ? `${pct}% · ` : ''}{count}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })() : null}

                {post.tags.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                        {post.tags.map((tag) => (
                            <button
                                key={tag}
                                type="button"
                                onClick={() => onTagClick?.(tag)}
                                className="text-xs font-semibold hover:underline"
                                style={{ color: 'var(--accent-ink)' }}
                            >
                                #{tag}
                            </button>
                        ))}
                    </div>
                ) : null}

                {reportNotice ? (
                    <div className="text-xs font-medium text-emerald-500">{reportNotice}</div>
                ) : null}

                {commentsOpen ? (
                    <div className="pt-2 border-t space-y-2.5" style={{ borderColor: 'var(--border)' }}>
                        {replyTo ? (
                            <div
                                className="flex items-center justify-between rounded-lg px-2.5 py-1 text-[11px]"
                                style={{ background: 'var(--accent-subtle)', color: 'var(--accent-ink)' }}
                            >
                                <span>Respondiendo a <strong>{replyTo.authorName}</strong></span>
                                <button type="button" onClick={() => setReplyTo(null)} className="font-bold hover:underline">
                                    Cancelar
                                </button>
                            </div>
                        ) : null}
                        <form onSubmit={handleAddComment} className="flex gap-2">
                            <input
                                type="text"
                                value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)}
                                placeholder={replyTo ? `Responder a ${replyTo.authorName}...` : 'Escribe un comentario...'}
                                className="flex-1 min-w-0 h-9 rounded-xl border px-3 text-xs outline-none"
                                style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}
                            />
                            <button
                                type="submit"
                                className="h-9 w-9 shrink-0 rounded-xl flex items-center justify-center"
                                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                aria-label="Enviar comentario"
                            >
                                <IconSend size={15} />
                            </button>
                        </form>
                        {(() => {
                            const rootIds = new Set(comments.filter((c) => !c.parentCommentId).map((c) => c.id));
                            const roots = comments.filter((c) => !c.parentCommentId || !rootIds.has(c.parentCommentId));
                            const repliesByParent = new Map<string, typeof comments>();
                            for (const cm of comments) {
                                if (cm.parentCommentId && rootIds.has(cm.parentCommentId)) {
                                    const arr = repliesByParent.get(cm.parentCommentId) ?? [];
                                    arr.push(cm);
                                    repliesByParent.set(cm.parentCommentId, arr);
                                }
                            }
                            return (
                                <div className="space-y-2">
                                    {roots.map((cm) => {
                                        const childReplies = repliesByParent.get(cm.id) ?? [];
                                        return (
                                            <div key={cm.id} className="space-y-1.5">
                                                <div className="text-xs flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <span className="font-semibold mr-1.5">{cm.authorName}</span>
                                                        <span style={{ color: 'var(--fg-muted)' }}>{cm.body}</span>
                                                        <div className="mt-0.5 flex items-center gap-3 text-[10px]" style={{ color: 'var(--fg-muted)' }}>
                                                            <button
                                                                type="button"
                                                                onClick={() => setReplyTo({ id: cm.id, authorName: cm.authorName })}
                                                                className="font-semibold hover:underline"
                                                            >
                                                                Responder
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleLikeComment(cm.id)}
                                                        className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold"
                                                        style={{ color: cm.likedByMe ? '#E11D48' : 'var(--fg-muted)' }}
                                                        aria-label="Me gusta comentario"
                                                    >
                                                        {cm.likedByMe ? <IconHeartFilled size={12} /> : <IconHeart size={12} />}
                                                        {(cm.likesCount ?? 0) > 0 ? cm.likesCount : ''}
                                                    </button>
                                                </div>
                                                {childReplies.length > 0 ? (
                                                    <div className="ml-2 pl-2.5 border-l space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                                                        {childReplies.map((rp) => (
                                                            <div key={rp.id} className="text-[11px] flex items-start justify-between gap-2">
                                                                <div className="min-w-0">
                                                                    <span className="font-semibold mr-1.5">{rp.authorName}</span>
                                                                    <span style={{ color: 'var(--fg-muted)' }}>{rp.body}</span>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handleLikeComment(rp.id)}
                                                                    className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold"
                                                                    style={{ color: rp.likedByMe ? '#E11D48' : 'var(--fg-muted)' }}
                                                                    aria-label="Me gusta respuesta"
                                                                >
                                                                    {rp.likedByMe ? <IconHeartFilled size={11} /> : <IconHeart size={11} />}
                                                                    {(rp.likesCount ?? 0) > 0 ? rp.likesCount : ''}
                                                                </button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : null}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                    </div>
                ) : null}

                {/* Refresh trigger placeholder for future mutation callbacks */}
                <button type="button" onClick={onMutated} className="hidden" aria-hidden="true" />
            </div>
        </article>
    );
}

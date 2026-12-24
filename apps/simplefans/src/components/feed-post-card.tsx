'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
    IconArrowUp,
    IconBookmark,
    IconBookmarkFilled,
    IconCheck,
    IconChevronLeft,
    IconChevronRight,
    IconCoin,
    IconDots,
    IconHeart,
    IconHeartFilled,
    IconLock,
    IconMessageCircle,
    IconMicrophone,
    IconPhoto,
    IconPlus,
    IconShare3,
    IconX,
} from '@tabler/icons-react';
import { SimpleMenu } from '@simple/ui/layout';
import { useAuth } from '@simple/auth';
import { getCachedCreatorProfile } from '@/lib/publish-bus';
import {
    convertFansAmount,
    fansFetch,
    formatFansMoney,
    trackFansPostView,
    type FansCurrencyCode,
    type FansFeedPost,
} from '@/lib/fans-api';
import { AiDisclosureBanner, CreatorTrustMarks } from './creator-badge';
import type { CheckoutTarget } from './checkout-sheet';
import { CreatorAvatar } from './fans-ui';

const POST_REPORT_REASONS = [
    { id: 'minor_safety', label: 'Posible menor de edad' },
    { id: 'non_consensual', label: 'Se publicó sin permiso' },
    { id: 'impersonation', label: 'Se hace pasar por otra persona' },
    { id: 'undisclosed_ai', label: 'Usa IA y no lo dice' },
    { id: 'fraud_catfishing', label: 'Engaño o estafa' },
    { id: 'copyright', label: 'Contenido robado' },
] as const;

export function FeedPostCard({
    post,
    displayCurrency,
    onOpenCheckout,
    onMutated,
    onTagClick,
    onClose,
    own = false,
}: {
    post: FansFeedPost;
    displayCurrency: FansCurrencyCode;
    onOpenCheckout: (target: CheckoutTarget) => void;
    onMutated: () => void;
    onTagClick?: (tag: string) => void;
    /** Abierta en una ventana: muestra el botón para cerrarla. */
    onClose?: () => void;
    /** La publicación es de quien la mira. */
    own?: boolean;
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
    const isOwnPost = own || Boolean(post.creator.isOwner) || getCachedCreatorProfile()?.id === post.creator.id;
    const [commentsOpen, setCommentsOpen] = useState(false);
    const [comments, setComments] = useState(post.recentComments);
    const [commentDraft, setCommentDraft] = useState('');
    const [replyTo, setReplyTo] = useState<{ id: string; authorName: string } | null>(null);
    const [reporting, setReporting] = useState(false);
    const [reportNotice, setReportNotice] = useState<string | null>(null);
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
        const flip = () => setComments((prev) =>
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
        flip();
        const res = await fansFetch<{ liked: boolean }>(`/api/fans/comments/${commentId}/like`, { method: 'POST' });
        if (!res.ok) flip();
    }

    async function handleReport(reason: (typeof POST_REPORT_REASONS)[number]['id']) {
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
                title: post.caption.slice(0, 70) || 'Publicación de pago',
            });
            return;
        }
        onOpenCheckout({
            kind: 'tip',
            creator: post.creator,
            amount: 5,
            currency: post.creator.currency,
            title: 'Propina',
        });
    }

    const price = (amount: number, from: FansCurrencyCode) => formatFansMoney(convertFansAmount(amount, from, displayCurrency), displayCurrency);
    const plansHref = `/creador/${post.creator.handle}?ver=planes`;
    const isVideoPost = post.postType === 'reel' || post.postType === 'video';
    const contents = (() => {
        const count = (type: string) => mediaList.filter((item) => item.mediaType === type).length;
        const seconds = mediaList.reduce((total, item) => total + (item.mediaType === 'video' ? Math.max(0, item.durationSeconds ?? 0) : 0), 0);
        const length = seconds > 0 ? ` de ${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}` : '';
        return [
            count('image') > 0 ? `${count('image')} ${count('image') === 1 ? 'foto' : 'fotos'}` : null,
            count('video') > 0 ? `${count('video')} ${count('video') === 1 ? 'video' : 'videos'}${length}` : null,
            count('audio') > 0 ? `${count('audio')} ${count('audio') === 1 ? 'audio' : 'audios'}` : null,
        ].filter(Boolean).join(' y ');
    })();
    const tip = (amount: number, title: string, postId?: string) => {
        if (!user) return openAuth('login');
        onOpenCheckout({ kind: 'tip', creator: post.creator, amount, currency: post.creator.currency, postId, title });
    };
    // Marca con el usuario, para saber de quién salió una copia.
    const watermark = user ? `ID ${user.id.slice(0, 8)}` : null;

    return (
        <article ref={cardRef} className="simple-card">
            <header className="flex items-center gap-3 p-4">
                <Link href={`/creador/${post.creator.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
                    <CreatorAvatar src={post.creator.avatarUrl} name={post.creator.displayName} />
                    <span className="min-w-0">
                        <span className="flex items-center gap-1.5">
                            <span className="truncate font-semibold">{post.creator.displayName}</span>
                            <CreatorTrustMarks creatorKind={post.creator.creatorKind} verificationStatus={post.creator.verificationStatus} lane={post.contentLane} size="sm" />
                        </span>
                        <span className="block truncate text-sm text-(--fg-muted)">
                            {isScheduledFuture && post.scheduledFor
                                ? `Sale el ${new Date(post.scheduledFor).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}`
                                : `@${post.creator.handle}${post.isPinned ? ', fijada' : ''}`}
                        </span>
                    </span>
                </Link>
                {!isOwnPost && (!following || followedHere) ? (
                    <button type="button" className="simple-round simple-round--muted" onClick={() => { setFollowedHere(true); void handleFollow(); }} aria-pressed={following} aria-label={following ? `Dejar de seguir a ${post.creator.displayName}` : `Seguir a ${post.creator.displayName}`}>
                        {following ? <IconCheck size={20} /> : <IconPlus size={20} />}
                    </button>
                ) : null}
                <SimpleMenu label="Más opciones" title="¿Qué pasa con esta publicación?" disabled={reporting} items={POST_REPORT_REASONS.map((reason) => ({ label: reason.label, onSelect: () => void handleReport(reason.id) }))} />
                {onClose ? <button type="button" onClick={onClose} aria-label="Cerrar" className="simple-round simple-round--muted"><IconX size={20} /></button> : null}
            </header>

            {media ? (
                <div className="relative aspect-[4/5] w-full overflow-hidden bg-(--bg-muted)" onDoubleClick={handleDoubleTapLike}>
                    {media.mediaType === 'video' && post.isUnlocked && activeSrc ? (
                        <div
                            className="relative size-full bg-black"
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
                            <video ref={hoverVideoRef} src={activeSrc} controls playsInline className="size-full object-cover" />
                            {watermark ? <span className="pointer-events-none absolute top-4 left-4 text-xs text-white/70">{watermark}</span> : null}
                        </div>
                    ) : media.mediaType === 'audio' && post.isUnlocked && activeSrc ? (
                        <div className="flex size-full flex-col items-center justify-center gap-4 p-6">
                            <IconMicrophone size={44} stroke={1.4} aria-hidden />
                            <audio src={activeSrc} controls className="w-full max-w-xs" />
                            {watermark ? <p className="text-xs text-(--fg-muted)">{watermark}</p> : null}
                        </div>
                    ) : activeSrc && failedMediaSrc !== activeSrc ? (
                        <img
                            src={activeSrc}
                            alt=""
                            aria-label={post.caption || post.creator.displayName}
                            onError={() => setFailedMediaSrc(activeSrc)}
                            className={`size-full object-cover ${canSeeSlide ? '' : 'scale-110 blur-xl'}`}
                        />
                    ) : (
                        <div className="flex size-full flex-col items-center justify-center gap-3 text-(--fg-muted)">
                            <IconPhoto size={32} stroke={1.4} aria-hidden />
                            {canSeeSlide ? <span>No pudimos cargar esta foto</span> : null}
                        </div>
                    )}

                    {heartBurst ? <span className="pointer-events-none absolute inset-0 z-30 grid place-items-center text-white"><IconHeartFilled size={88} className="fans-celebrate" /></span> : null}

                    {mediaList.length > 1 && (post.isUnlocked || hasAnyFreePreview) ? (
                        <>
                            <span className="simple-listing__chips"><span>{slideIdx + 1} de {mediaList.length}</span></span>
                            {slideIdx > 0 ? <button type="button" className="simple-round absolute top-1/2 left-3 z-20 -translate-y-1/2 bg-white! text-black!" onClick={() => setSlideIdx((index) => Math.max(0, index - 1))} aria-label="Foto anterior"><IconChevronLeft size={20} /></button> : null}
                            {slideIdx < mediaList.length - 1 ? <button type="button" className="simple-round absolute top-1/2 right-3 z-20 -translate-y-1/2 bg-white! text-black!" onClick={() => setSlideIdx((index) => Math.min(mediaList.length - 1, index + 1))} aria-label="Foto siguiente"><IconChevronRight size={20} /></button> : null}
                        </>
                    ) : null}

                    {!canSeeSlide ? (
                        <div className="absolute inset-x-3 bottom-3 z-10 grid gap-4 rounded-[1.75rem] bg-white p-5 text-[#0B0B0C]">
                            <div className="flex items-start gap-3">
                                <IconLock size={24} className="mt-0.5 shrink-0" aria-hidden />
                                <div>
                                    <p className="text-lg leading-snug font-semibold">{post.visibility === 'ppv' ? contents || 'Contenido de pago' : `Solo para suscriptores${post.minTierName ? ` de ${post.minTierName}` : ''}`}</p>
                                    <p className="mt-0.5 text-sm text-[#5F5F66]">
                                        {post.visibility === 'ppv'
                                            ? `Pagas una vez y queda tuyo${post.unlocksCount > 1 ? `. Ya lo compraron ${post.unlocksCount}` : ''}.`
                                            : contents || 'Incluye todo lo que publica.'}
                                    </p>
                                </div>
                            </div>
                            {post.visibility === 'ppv' ? (
                                <button type="button" onClick={triggerUnlock} className="simple-chip min-h-14! w-full bg-[#0B0B0C]! font-semibold! text-white!">Ver por {price(post.ppvPriceAmount, post.currency)}</button>
                            ) : (
                                <Link href={plansHref} className="simple-chip min-h-14! w-full bg-[#0B0B0C]! font-semibold! text-white!">
                                    {post.entryTierPriceAmount ? `Suscribirme desde ${price(post.entryTierPriceAmount, (post.entryTierCurrency as FansCurrencyCode) || post.currency)}` : 'Ver planes'}
                                </Link>
                            )}
                        </div>
                    ) : null}
                </div>
            ) : null}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4 sm:p-5">
                {isSlideFreePreview ? (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <p>{lockedRemaining === 1 ? 'Falta 1 por ver' : `Faltan ${lockedRemaining} por ver`}</p>
                        {post.visibility === 'ppv'
                            ? <button type="button" onClick={triggerUnlock} className="simple-chip simple-chip--ink">Ver todo por {price(post.ppvPriceAmount, post.currency)}</button>
                            : <Link href={plansHref} className="simple-chip simple-chip--ink">Suscribirme</Link>}
                    </div>
                ) : null}

                <div className="-mx-1 flex items-center gap-1">
                    <button type="button" onClick={() => void handleLike()} className="inline-flex min-h-11 items-center gap-1.5 px-2 font-semibold" aria-label={`Me gusta, ${likesCount}`} aria-pressed={liked}>
                        <span key={liked ? 'on' : 'off'} className={liked ? 'fans-heart-pop' : ''}>{liked ? <IconHeartFilled size={24} /> : <IconHeart size={24} />}</span> {likesCount}
                    </button>
                    <button type="button" onClick={() => setCommentsOpen((open) => !open)} className="inline-flex min-h-11 items-center gap-1.5 px-2 font-semibold" aria-label="Comentarios" aria-expanded={commentsOpen}>
                        <IconMessageCircle size={24} /> {post.commentsCount + Math.max(0, comments.length - post.recentComments.length)}
                    </button>
                    <button type="button" onClick={() => void handleShare()} className="inline-flex min-h-11 items-center gap-1.5 px-2" aria-label="Copiar enlace"><IconShare3 size={24} /> {copied ? <span className="text-sm">Copiado</span> : null}</button>
                    <button type="button" onClick={() => void handleBookmark()} className="inline-flex min-h-11 items-center px-2" aria-label={bookmarked ? 'Quitar de guardados' : 'Guardar'} aria-pressed={bookmarked}>{bookmarked ? <IconBookmarkFilled size={24} /> : <IconBookmark size={24} />}</button>
                    {!isOwnPost ? <button type="button" onClick={() => tip(5, `Propina para @${post.creator.handle}`, goalTarget > 0 ? post.id : undefined)} className="simple-round simple-round--muted ml-auto" aria-label="Dar una propina"><IconCoin size={20} /></button> : null}
                </div>

                {post.caption ? <p className="leading-relaxed whitespace-pre-line">{post.caption}</p> : null}
                {post.tags.length > 0 ? (
                    <p className="-mt-2 flex flex-wrap gap-x-3 text-(--fg-muted)">
                        {post.tags.map((tag) => <button key={tag} type="button" onClick={() => onTagClick?.(tag)} className="min-h-8 hover:text-(--fg)">#{tag}</button>)}
                    </p>
                ) : null}
                {post.collaborators.length > 0 ? (
                    <p className="flex flex-wrap items-center gap-x-1.5">Con {post.collaborators.map((person) => <Link key={person.id} href={`/creador/${person.handle}`} className="simple-link">@{person.handle}</Link>)}</p>
                ) : null}

                {goalTarget > 0 && post.goalTitle ? (
                    <div className="grid gap-3 rounded-[1.25rem] bg-(--bg-subtle) p-4">
                        <div>
                            <p className="font-semibold">{post.goalTitle}</p>
                            <p className="text-sm text-(--fg-muted)">{price(goalRaised, post.currency)} de {price(goalTarget, post.currency)}</p>
                        </div>
                        <progress className="simple-progress" max={100} value={goalPct} aria-label="Avance de la meta" />
                        {!isOwnPost ? <button type="button" onClick={() => tip(post.creator.currency === 'CLP' ? 5000 : 10, post.goalTitle || 'Aporte a la meta', post.id)} className="simple-chip bg-(--surface)!">Aportar</button> : null}
                    </div>
                ) : null}

                {post.interactive?.question && (post.interactive.options?.length ?? 0) > 0 ? (
                    <PollOptions question={post.interactive.question} options={post.interactive.options ?? []} counts={pollCounts} mine={myVote} onVote={(key) => void handlePollVote(key)} />
                ) : null}

                {post.creator.isAiProfile ? <AiDisclosureBanner text={post.creator.aiDisclosureText} compact /> : null}
                {reportNotice ? <p role="status">{reportNotice}</p> : null}

                {commentsOpen ? (
                    <div className="animate-fade-in grid gap-4 border-t border-(--border) pt-4">
                        {replyTo ? (
                            <p className="flex items-center justify-between gap-3 text-sm">
                                <span>Respondes a <strong className="font-semibold">{replyTo.authorName}</strong></span>
                                <button type="button" onClick={() => setReplyTo(null)} className="simple-link">Cancelar</button>
                            </p>
                        ) : null}
                        <form onSubmit={handleAddComment} className="flex gap-2">
                            <input type="text" value={commentDraft} onChange={(e) => setCommentDraft(e.target.value)} aria-label="Tu comentario" placeholder={replyTo ? 'Tu respuesta' : 'Escribe un comentario'} className="form-input min-w-0 flex-1" />
                            <button type="submit" className="simple-round bg-(--accent)! text-(--accent-contrast)!" aria-label="Enviar comentario"><IconArrowUp size={20} /></button>
                        </form>
                        {comments.filter((comment) => !comment.parentCommentId || !comments.some((other) => other.id === comment.parentCommentId)).map((comment) => (
                            <div key={comment.id} className="grid gap-3">
                                <CommentLine comment={comment} onLike={() => void handleLikeComment(comment.id)} onReply={() => setReplyTo({ id: comment.id, authorName: comment.authorName })} />
                                {comments.filter((reply) => reply.parentCommentId === comment.id).map((reply) => (
                                    <div key={reply.id} className="ml-4 border-l border-(--border) pl-4"><CommentLine comment={reply} onLike={() => void handleLikeComment(reply.id)} /></div>
                                ))}
                            </div>
                        ))}
                    </div>
                ) : null}
            </div>
        </article>
    );
}

type PostComment = FansFeedPost['recentComments'][number];

function CommentLine({ comment, onLike, onReply }: { comment: PostComment; onLike: () => void; onReply?: () => void }) {
    return (
        <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
                <p><strong className="font-semibold">{comment.authorName}</strong> {comment.body}</p>
                {onReply ? <button type="button" onClick={onReply} className="min-h-8 text-sm text-(--fg-muted)">Responder</button> : null}
            </div>
            <button type="button" onClick={onLike} className="inline-flex min-h-8 shrink-0 items-center gap-1 text-sm" aria-label="Me gusta este comentario" aria-pressed={Boolean(comment.likedByMe)}>
                {comment.likedByMe ? <IconHeartFilled size={18} /> : <IconHeart size={18} />} {(comment.likesCount ?? 0) > 0 ? comment.likesCount : null}
            </button>
        </div>
    );
}

/** Pregunta con opciones: el relleno de cada una muestra su parte de los votos. */
export function PollOptions({ question, options, counts, mine, onVote }: {
    question: string;
    options: Array<{ key: string; label: string }>;
    counts: Record<string, number>;
    mine: string | null;
    onVote: (key: string) => void;
}) {
    const total = options.reduce((sum, option) => sum + (counts[option.key] ?? 0), 0);
    return (
        <div className="grid gap-2">
            <p className="font-semibold">{question}</p>
            {options.map((option) => {
                const share = total > 0 ? Math.round(((counts[option.key] ?? 0) / total) * 100) : 0;
                const voted = mine === option.key;
                return (
                    <button key={option.key} type="button" onClick={() => onVote(option.key)} aria-pressed={voted} className="simple-poll">
                        <progress max={100} value={mine ? share : 0} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{option.label}</span>
                        {mine ? <span className="tabular-nums">{share}%</span> : null}
                    </button>
                );
            })}
            {total > 0 ? <p className="text-sm text-(--fg-muted)">{total} {total === 1 ? 'voto' : 'votos'}</p> : null}
        </div>
    );
}

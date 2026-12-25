'use client';

import Link from 'next/link';
import type { CSSProperties, FormEvent } from 'react';
import { IconArrowUp, IconChevronLeft, IconChevronRight, IconCoin, IconVolume, IconVolumeOff, IconX } from '@tabler/icons-react';
import { resolveStoryBackground, type FansFeedPost } from '@/lib/fans-api';
import { CreatorTrustMarks } from './creator-badge';
import { CreatorAvatar } from './fans-ui';
import { PollOptions } from './feed-post-card';

/** Historia de 24 horas a pantalla completa: foto, video o texto sobre un color. */
export function StoryViewer({ story, stories, progress, muted, reply, live, onSelect, onToggleMuted, onReplyChange, onReply, onVote, onTip }: {
    story: FansFeedPost;
    stories: FansFeedPost[];
    progress: number;
    muted: boolean;
    reply: string;
    live: boolean;
    onSelect: (story: FansFeedPost | null) => void;
    onToggleMuted: () => void;
    onReplyChange: (value: string) => void;
    onReply: (event: FormEvent) => void;
    onVote: (key: string) => void;
    onTip: () => void;
}) {
    const media = story.media[0];
    const src = media?.url || media?.previewUrl || '';
    const isVideo = media?.mediaType === 'video' && Boolean(media.url);
    const index = stories.findIndex((item) => item.id === story.id);
    const previous = index > 0 ? stories[index - 1] : null;
    const next = index < stories.length - 1 ? stories[index + 1] : null;
    const button = 'simple-round bg-white! text-black!';

    return (
        <div role="dialog" aria-modal="true" aria-label={`Historia de ${story.creator.displayName}`} className="modal-overlay modal-overlay--media fixed inset-0 z-[80] flex items-center justify-center sm:p-4" onClick={() => onSelect(null)}>
            <div onClick={(event) => event.stopPropagation()} className={`relative flex h-dvh w-full flex-col justify-between overflow-hidden text-white sm:h-[86vh] sm:max-w-md sm:rounded-[2.25rem] ${src ? 'bg-black' : 'bg-(--story)'}`} style={{ '--story': resolveStoryBackground(story.interactive?.bgGradient) } as CSSProperties}>
                {src ? (
                    <>
                        {isVideo
                            ? <video key={src} src={src} autoPlay loop muted={muted} playsInline className="absolute inset-0 size-full object-cover" />
                            : <img src={src} alt={story.caption || `Historia de ${story.creator.displayName}`} className="absolute inset-0 size-full object-cover" />}
                        <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-black/60 via-transparent via-45% to-black/80" />
                    </>
                ) : null}

                <div className="relative z-20 grid gap-4 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
                    <div className="flex gap-1.5">
                        {stories.map((item, position) => <progress key={item.id} className="simple-progress h-1! flex-1 bg-white/35! [&::-webkit-progress-bar]:bg-white/35! [&::-webkit-progress-value]:bg-white!" max={100} value={position < index ? 100 : position === index ? progress : 0} aria-hidden="true" />)}
                    </div>
                    <div className="flex items-center gap-3">
                        <Link href={live ? '/live' : `/creador/${story.creator.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
                            <CreatorAvatar src={story.creator.avatarUrl} name={story.creator.displayName} />
                            <span className="min-w-0">
                                <span className="flex items-center gap-1.5"><span className="truncate font-semibold">{story.creator.displayName}</span><CreatorTrustMarks creatorKind={story.creator.creatorKind} verificationStatus={story.creator.verificationStatus} size="sm" /></span>
                                {live ? <span className="block text-sm">En vivo ahora, entrar</span> : null}
                            </span>
                        </Link>
                        {isVideo ? <button type="button" onClick={onToggleMuted} aria-label={muted ? 'Activar sonido' : 'Silenciar'} className={button}>{muted ? <IconVolumeOff size={20} /> : <IconVolume size={20} />}</button> : null}
                        <button type="button" onClick={() => onSelect(null)} aria-label="Cerrar" className={button}><IconX size={20} /></button>
                    </div>
                </div>

                <div className="relative z-10 flex flex-1 items-center justify-center px-6">
                    {!src && story.caption ? <p className="text-center text-[1.75rem] leading-tight font-semibold tracking-tight whitespace-pre-line text-balance">{story.caption}</p> : null}
                    {previous ? <button type="button" onClick={() => onSelect(previous)} className={`${button} absolute left-3`} aria-label="Historia anterior"><IconChevronLeft size={20} /></button> : null}
                    {next ? <button type="button" onClick={() => onSelect(next)} className={`${button} absolute right-3`} aria-label="Historia siguiente"><IconChevronRight size={20} /></button> : null}
                </div>

                <div className="relative z-20 grid gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    {src && story.caption ? <p className="text-lg leading-snug">{story.caption}</p> : null}
                    {story.interactive?.question && (story.interactive.options?.length ?? 0) > 0 ? (
                        <div className="rounded-[1.25rem] bg-(--surface) p-4 text-(--fg)">
                            <PollOptions question={story.interactive.question} options={story.interactive.options ?? []} counts={story.pollVoteCounts ?? {}} mine={story.myStoryVote ?? null} onVote={onVote} />
                        </div>
                    ) : null}
                    <form onSubmit={onReply} className="flex items-center gap-2">
                        <input type="text" value={reply} onChange={(event) => onReplyChange(event.target.value)} aria-label="Tu respuesta" placeholder="Responder" className="form-input min-w-0 flex-1 rounded-full! bg-white! text-black! placeholder:text-(--mute)!" />
                        {reply.trim()
                            ? <button type="submit" className={button} aria-label="Enviar respuesta"><IconArrowUp size={20} /></button>
                            : <button type="button" onClick={onTip} className={button} aria-label="Dar una propina"><IconCoin size={20} /></button>}
                    </form>
                </div>
            </div>
        </div>
    );
}

'use client';

import { useEffect, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import type { TicketReviewView } from '@simple/types';
import { fetchOrganizerReviews } from '@/lib/tickets-public-api';

export function OrganizerReviews({ slug }: { slug: string }) {
    const [reviews, setReviews] = useState<TicketReviewView[]>([]);
    useEffect(() => { void fetchOrganizerReviews(slug).then((r) => setReviews(r.reviews)).catch(() => {}); }, [slug]);
    if (!reviews.length) return null;
    return (
        <section>
            <h2 className="mb-1 text-xl font-semibold tracking-tight">Opiniones de asistentes</h2>
            <p className="mb-4 text-sm text-(--fg-muted)">Solo opinan personas que compraron su entrada.</p>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {reviews.map((r) => (
                    <article key={r.id} className="simple-card space-y-2 p-6">
                        <p className="flex items-center justify-between gap-3 font-semibold">{r.authorName}<span className="tabular-nums inline-flex items-center gap-1"><IconStarFilled size={14}  />{r.rating}</span></p>
                        <p className="text-sm text-(--fg-muted)">{r.eventTitle}</p>
                        {r.comment ? <p className="text-(--fg-muted)">{r.comment}</p> : null}
                        {r.reply ? <p className="rounded-(--radius-small) bg-(--bg-subtle) p-4 text-(--fg-muted)"><strong className="text-(--fg)">Respuesta:</strong> {r.reply}</p> : null}
                    </article>
                ))}
            </div>
        </section>
    );
}

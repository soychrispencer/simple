'use client';

import { useEffect, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import { normalizeGroupRating } from '@/lib/marketplace-group-display';
import { serenatasApi, type ProviderGroup, type ProviderGroupReview } from '@/lib/serenatas-api';

function formatReviewDate(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', { month: 'short', year: 'numeric' }).format(date);
}

export function MariachiReviewsSection({ group }: { group: ProviderGroup }) {
    const summary = normalizeGroupRating(group);
    const [reviews, setReviews] = useState<ProviderGroupReview[]>([]);

    useEffect(() => {
        if (summary.count <= 0) {
            setReviews([]);
            return;
        }
        let cancelled = false;
        void serenatasApi.marketplaceGroupReviews(group.slug).then((response) => {
            if (cancelled) return;
            if (response.ok && Array.isArray(response.items)) {
                setReviews(response.items);
            } else {
                setReviews([]);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [group.slug, summary.count]);

    if (summary.count <= 0) return null;

    return (
        <section id="valoraciones" className="grid scroll-mt-24 gap-3">
            <div className="flex items-baseline justify-between gap-3">
                <h2 className="type-section-title">Opiniones</h2>
                <p className="flex items-center gap-1.5 font-semibold"><IconStarFilled size={16} aria-hidden /> {summary.average.toFixed(1)}</p>
            </div>
            {reviews.length === 0 ? (
                <p className="text-(--fg-muted)">Promedio de {summary.count} {summary.count === 1 ? 'cliente' : 'clientes'} que ya tuvieron su serenata.</p>
            ) : (
                <ul className="simple-card px-5 py-2">
                    {reviews.map((review) => (
                        <li key={`${review.confirmedAt}-${review.rating}`} className="border-b border-(--border) py-4 last:border-b-0">
                            <p className="flex items-center justify-between gap-3">
                                <span className="flex gap-0.5" role="img" aria-label={`${review.rating} de 5 estrellas`}>
                                    {Array.from({ length: 5 }, (_, index) => <IconStarFilled key={index} size={14} className={index < review.rating ? '' : 'text-(--fg-faint)'} aria-hidden />)}
                                </span>
                                <span className="text-sm text-(--fg-muted)">{formatReviewDate(review.confirmedAt)}</span>
                            </p>
                            {review.comment ? <p className="mt-2 leading-relaxed">{review.comment}</p> : null}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

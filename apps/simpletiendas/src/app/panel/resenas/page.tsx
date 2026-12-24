'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import type { TiendaReviewView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader } from '@simple/ui/panel';
import { ReplyForm } from '@/components/panel/reply-form';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function SellerReviewsPage() {
    const [reviews, setReviews] = useState<TiendaReviewView[]>([]);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ reviews: TiendaReviewView[] }>('/api/tiendas/panel/reviews');
        if (res.ok && res.data?.reviews) setReviews(res.data.reviews);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleReply = async (reviewId: string, reply: string) => {
        setError('');
        const res = await tiendasFetch(`/api/tiendas/panel/reviews/${encodeURIComponent(reviewId)}/reply`, {
            method: 'POST',
            body: JSON.stringify({ reply }),
        });
        if (res.ok) await load();
        else setError(res.error || 'No pudimos publicar tu respuesta.');
    };

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Opiniones" description="De quienes ya recibieron su pedido. Tus respuestas las ven todos." />
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? <SimpleLoading /> : reviews.length === 0 ? (
                <PanelEmptyState title="Sin opiniones" description="Aparecerán cuando tus compradores califiquen un pedido entregado." />
            ) : (
                <ul className="grid gap-3">
                    {reviews.map((review) => (
                        <li key={review.id} className="simple-card grid gap-3 p-5">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="truncate font-semibold">{review.buyerName}</p>
                                    {review.orderNumber ? <p className="text-sm text-(--fg-muted)">Pedido {review.orderNumber}</p> : null}
                                </div>
                                <span className="inline-flex shrink-0 items-center gap-1 text-lg font-semibold" aria-label={`${review.rating} de 5`}><IconStarFilled size={18} aria-hidden /> {review.rating}</span>
                            </div>
                            {review.comment ? <p>{review.comment}</p> : null}
                            {review.sellerReply
                                ? <p className="text-(--fg-muted)">Respondiste: {review.sellerReply}</p>
                                : <ReplyForm label="Responder o agradecer" onSend={(text) => handleReply(review.id, text)} />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

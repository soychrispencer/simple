'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TiendaReviewView } from '@simple/types';
import { PanelNotice, PanelPageHeader, PanelReviews } from '@simple/ui/panel';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function SellerReviewsPage() {
    const [reviews, setReviews] = useState<TiendaReviewView[] | null>(null);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ reviews: TiendaReviewView[] }>('/api/tiendas/panel/reviews');
        setReviews(res.ok && res.data?.reviews ? res.data.reviews : []);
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
        else {
            setError(res.error || 'No pudimos publicar tu respuesta.');
            throw new Error('reply');
        }
    };

    return (
        <div>
            <PanelPageHeader title="Opiniones" />
            {error ? <PanelNotice tone="error" className="mb-4">{error}</PanelNotice> : null}
            <PanelReviews
                reviews={reviews?.map((item) => ({ id: item.id, rating: item.rating, name: item.buyerName, about: item.orderNumber ? `Pedido ${item.orderNumber}` : undefined, comment: item.comment, reply: item.sellerReply })) ?? null}
                empty={{ title: 'Aún no hay opiniones', description: 'Aparecen cuando tus compradores califican un pedido entregado.' }}
                onReply={handleReply}
            />
        </div>
    );
}

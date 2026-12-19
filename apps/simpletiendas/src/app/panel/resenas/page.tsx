'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconStarFilled } from '@tabler/icons-react';
import type { TiendaReviewView } from '@simple/types';
import { PanelButton, PanelPageHeader } from '@simple/ui/panel';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function SellerReviewsPage() {
    const [reviews, setReviews] = useState<TiendaReviewView[]>([]);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        const res = await tiendasFetch<{ reviews: TiendaReviewView[] }>('/api/tiendas/panel/reviews');
        if (res.ok && res.data?.reviews) setReviews(res.data.reviews);
        setLoading(false);
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleReply = async (reviewId: string) => {
        const reply = (drafts[reviewId] ?? '').trim();
        if (!reply) return;
        const res = await tiendasFetch(`/api/tiendas/panel/reviews/${encodeURIComponent(reviewId)}/reply`, {
            method: 'POST',
            body: JSON.stringify({ reply }),
        });
        if (res.ok) void load();
    };

    return (
        <div className="space-y-4">
            <PanelPageHeader
                title="Reseñas verificadas de tu vitrina"
                description="Solo compradores con pedido entregado pueden evaluar. Tus respuestas son públicas en tu vitrina y fichas de producto."
            />

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando…</div>
            ) : reviews.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                    Aún no tienes reseñas registradas en pedidos entregados.
                </div>
            ) : (
                <div className="space-y-3">
                    {reviews.map((rev) => (
                        <div key={rev.id} className="rounded-2xl border border-(--border) bg-(--surface) p-5 text-xs">
                            <div className="mb-1.5 flex items-center justify-between">
                                <span className="font-bold text-(--fg)">
                                    {rev.buyerName} {rev.orderNumber ? `· Pedido ${rev.orderNumber}` : ''}
                                </span>
                                <span className="inline-flex items-center gap-1 font-bold text-amber-500">
                                    <IconStarFilled size={13} /> {rev.rating}.0 / 5.0
                                </span>
                            </div>
                            <p className="text-sm text-(--fg)">{rev.comment || 'Compra verificada sin comentario adicional.'}</p>

                            {rev.sellerReply ? (
                                <p className="mt-2.5 border-l-2 border-(--accent) pl-3 text-(--fg-muted)">
                                    <strong>Tu respuesta pública:</strong> {rev.sellerReply}
                                </p>
                            ) : (
                                <div className="mt-3 flex gap-2">
                                    <input
                                        type="text"
                                        value={drafts[rev.id] ?? ''}
                                        onChange={(e) => setDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                                        placeholder="Agradece o responde públicamente a esta reseña…"
                                        className="h-9 flex-1 rounded-xl border border-(--border) bg-(--bg) px-3"
                                    />
                                    <PanelButton type="button" variant="primary" onClick={() => void handleReply(rev.id)} className="h-9 px-4 text-xs">
                                        Publicar respuesta
                                    </PanelButton>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

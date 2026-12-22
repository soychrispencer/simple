'use client';

import { useEffect, useState } from 'react';
import { IconHeart, IconTrendingDown } from '@tabler/icons-react';
import type { TiendaProductCardView } from '@simple/types';
import { PanelPageHeader, PanelStatusBadge } from '@simple/ui/panel';
import { ProductCard } from '@/components/public/product-card';
import { formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

type SavedFavoriteItem = TiendaProductCardView & {
    savedPriceClp?: number | null;
};

export default function BuyerFavoritesPage() {
    const [items, setItems] = useState<SavedFavoriteItem[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void tiendasFetch<{ items: SavedFavoriteItem[] }>('/api/tiendas/favorites').then((res) => {
            if (res.ok && res.data) setItems(res.data.items);
            setLoading(false);
        });
    }, []);

    const droppedCount = items.filter((it) => it.savedPriceClp && it.priceClp < it.savedPriceClp).length;

    return (
        <div className="space-y-5">
            <PanelPageHeader
                title="Productos guardados y alertas"
                description="Te avisamos en la campana y por correo cuando uno de tus favoritos baja de precio o recupera stock."
                actions={<PanelStatusBadge tone="accent" label="Alertas activas" />}
            />

            {droppedCount > 0 ? (
                <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <IconTrendingDown size={17} />
                    <span>
                        ¡Buenas noticias! {droppedCount === 1 ? '1 producto guardado bajó' : `${droppedCount} productos guardados bajaron`} de precio desde que {droppedCount === 1 ? 'lo agregaste' : 'los agregaste'}.
                    </span>
                </div>
            ) : null}

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando…</div>
            ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                    <IconHeart size={30} className="mx-auto mb-2" />
                    Aún no tienes productos guardados.
                </div>
            ) : (
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
                    {items.map((product) => {
                        const priceDropClp =
                            product.savedPriceClp && product.priceClp < product.savedPriceClp
                                ? product.savedPriceClp - product.priceClp
                                : 0;
                        return (
                            <div key={product.id} className="flex flex-col gap-1.5">
                                {priceDropClp > 0 ? (
                                    <div className="inline-flex items-center gap-1 self-start rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                        <IconTrendingDown size={13} /> ¡Bajó {formatClp(priceDropClp)} desde que lo guardaste!
                                    </div>
                                ) : null}
                                <ProductCard product={product} />
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

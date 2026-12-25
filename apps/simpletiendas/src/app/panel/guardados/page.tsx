'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TiendaProductCardView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader, PanelSectionTabs } from '@simple/ui/panel';
import { purchaseTabs } from '@/components/panel/panel-section-tabs';
import { ProductCard } from '@/components/public/product-card';
import { formatClp } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

type SavedProduct = TiendaProductCardView & { savedPriceClp?: number | null };

const priceDrop = (product: SavedProduct) => Math.max(0, (product.savedPriceClp ?? 0) - product.priceClp);

export default function SavedProductsPage() {
    const [items, setItems] = useState<SavedProduct[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        void tiendasFetch<{ items: SavedProduct[] }>('/api/tiendas/favorites').then((res) => {
            if (res.data) setItems(res.data.items);
            else setFailed(true);
        });
    }, []);

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Tus compras" description="Te avisamos si bajan de precio o vuelve el stock." />
            <PanelSectionTabs items={purchaseTabs} activeKey="guardados" ariaLabel="Secciones de tus compras" />
            {failed ? <PanelNotice tone="error">No pudimos cargar tus guardados.</PanelNotice> : !items ? <SimpleLoading /> : items.length === 0 ? (
                <PanelEmptyState title="Aún no guardas nada" description="Toca el corazón de un producto para encontrarlo aquí." action={<Link href="/explorar" className="simple-chip simple-chip--ink">Ver productos</Link>} />
            ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                    {items.map((product) => (
                        <div key={product.id} className="grid grid-rows-[1fr_auto] gap-2">
                            <ProductCard product={product} />
                            {priceDrop(product) > 0 ? <p className="px-2 text-sm font-semibold">Bajó {formatClp(priceDrop(product))}</p> : null}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

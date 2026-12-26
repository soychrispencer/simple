'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { IconArrowRight, IconSearch } from '@tabler/icons-react';
import type { TiendaFeaturedStoreCardView } from '@simple/types';
import { OperatorDirectoryGrid } from '@simple/ui/operator-directory';
import { StoreFrame } from '@/components/layout/store-frame';
import { StoreCard } from '@/components/public/store-card';
import { tiendasFetch, type TiendasStoresListResponse } from '@/lib/tiendas-api';

export function StoresPage({ initial }: { initial: TiendaFeaturedStoreCardView[] | null }) {
    const [stores, setStores] = useState(initial);
    const [failed, setFailed] = useState(false);
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (initial) return;
        void tiendasFetch<TiendasStoresListResponse>('/api/public/tiendas/stores').then((res) => {
            if (res.data?.stores) setStores(res.data.stores);
            else setFailed(true);
        });
    }, [initial]);

    const visible = useMemo(() => {
        const term = query.trim().toLowerCase();
        return (stores ?? []).filter((store) => [store.displayName, store.bio, store.communeName].some((text) => text?.toLowerCase().includes(term)));
    }, [query, stores]);

    const status = failed ? 'No disponible por ahora' : !stores ? 'Buscando…' : `${visible.length} ${visible.length === 1 ? 'tienda' : 'tiendas'}`;

    return (
        <StoreFrame>
            <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8">
                <header>
                    <h1 className="type-page-title">Tiendas</h1>
                    <p className="mt-2 text-(--fg-muted)" role="status">{status}</p>
                </header>

                <label className="simple-search">
                    <IconSearch size={20} className="shrink-0" aria-hidden />
                    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre o comuna" aria-label="Buscar una tienda" autoComplete="off" />
                </label>

                {failed ? (
                    <p className="simple-notice simple-notice--error">No pudimos cargar las tiendas. Recarga la página en un momento.</p>
                ) : stores && visible.length === 0 ? (
                    <div className="simple-card p-6">
                        <p className="text-xl font-semibold tracking-tight">{query.trim() ? 'Ninguna tienda con ese nombre' : 'Aún no hay tiendas publicadas'}</p>
                    </div>
                ) : (
                    <OperatorDirectoryGrid>
                        {stores
                            ? visible.map((store) => <StoreCard key={store.id} store={store} />)
                            : Array.from({ length: 6 }, (_, index) => <div key={index} className="simple-listing min-h-80 animate-pulse" aria-hidden />)}
                    </OperatorDirectoryGrid>
                )}

                <Link href="/vender" className="simple-card flex items-center justify-between gap-4 p-6 lg:p-8">
                    <span>
                        <span className="block text-xl font-semibold tracking-tight">¿Tienes una tienda?</span>
                        <span className="mt-1 block text-(--fg-muted)">Publica gratis y sin comisión por venta.</span>
                    </span>
                    <span className="simple-round simple-round--muted" aria-hidden><IconArrowRight size={20} /></span>
                </Link>
            </div>
        </StoreFrame>
    );
}

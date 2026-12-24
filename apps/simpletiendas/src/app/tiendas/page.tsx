'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { IconBuildingStore, IconSearch, IconShieldCheck } from '@tabler/icons-react';
import type { TiendaFeaturedStoreCardView } from '@simple/types';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { OfficialStoreCard } from '@/components/public/official-store-card';
import { tiendasFetch, type TiendasStoresListResponse } from '@/lib/tiendas-api';

export default function OfficialStoresDirectoryPage() {
    const [stores, setStores] = useState<TiendaFeaturedStoreCardView[]>([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');

    useEffect(() => {
        void tiendasFetch<TiendasStoresListResponse>('/api/public/tiendas/stores').then((res) => {
            if (res.ok && res.data?.stores) setStores(res.data.stores);
            setLoading(false);
        });
    }, []);

    const filtered = useMemo(() => {
        const term = q.trim().toLowerCase();
        if (!term) return stores;
        return stores.filter(
            (s) =>
                s.displayName.toLowerCase().includes(term)
                || (s.bio ?? '').toLowerCase().includes(term)
                || (s.communeName ?? '').toLowerCase().includes(term),
        );
    }, [q, stores]);

    return (
        <>
            <Header />
            <main className="flex-1 bg-(--bg-canvas) py-7">
                <div className="container-app">
                    <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-(--border) bg-(--surface) p-5 sm:flex-row sm:items-center sm:p-6">
                        <div>
                            <span className="inline-flex items-center gap-1 rounded-full bg-(--accent-subtle) px-3 py-1 text-xs font-bold text-(--accent-ink)">
                                <IconShieldCheck size={14} /> Tiendas Oficiales y Verificadas
                            </span>
                            <h1 className="type-public-title mt-2 text-(--fg)">
                                Compra directo a las mejores tiendas en Chile
                            </h1>
                            <p className="mt-1 text-xs text-(--fg-muted) sm:text-sm">
                                Cada tienda verificada cuenta con RUT validado, despacho trazable y 0% recargo por comisión.
                            </p>
                        </div>

                        <div className="relative w-full sm:w-72">
                            <IconSearch size={16} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-(--fg-muted)" />
                            <input
                                type="search"
                                value={q}
                                onChange={(e) => setQ(e.target.value)}
                                placeholder="Buscar marca o tienda…"
                                className="h-10 w-full rounded-xl border border-(--border) bg-(--bg) pr-3 pl-9 text-xs outline-none focus:border-(--accent)"
                            />
                        </div>
                    </div>

                    {loading ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {[1, 2, 3, 4].map((n) => (
                                <div key={n} className="h-72 animate-pulse rounded-2xl bg-(--surface)" />
                            ))}
                        </div>
                    ) : filtered.length ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {filtered.map((store, idx) => (
                                <OfficialStoreCard key={store.id} store={store} index={idx} />
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-12 text-center">
                            <IconBuildingStore size={36} className="mx-auto mb-2 text-(--fg-muted)" />
                            <p className="text-sm font-bold text-(--fg)">No encontramos tiendas con ese nombre</p>
                        </div>
                    )}

                    <div className="mt-10 rounded-2xl border border-(--accent-border) bg-(--surface) p-5 text-center text-xs text-(--fg-muted)">
                        ¿Quieres sumar tu marca al directorio oficial?{' '}
                        <Link href="/vender" className="font-bold text-(--accent-ink) hover:underline">
                            Abre tu Tienda Oficial con 0% comisión →
                        </Link>
                    </div>
                </div>
            </main>
            <Footer />
        </>
    );
}

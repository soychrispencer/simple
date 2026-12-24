'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
    IconBolt,
    IconBuildingStore,
    IconCheck,
    IconMapPin,
    IconSearch,
    IconShare,
    IconShieldCheck,
    IconShoppingBag,
    IconStarFilled,
    IconTicket,
    IconTruck,
} from '@tabler/icons-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ProductCard } from '@/components/public/product-card';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';
import type { TiendaProductCardView } from '@simple/types';
import { tiendasFetch, type TiendaPublicStoreResponse, type TiendasProductsSearchResponse } from '@/lib/tiendas-api';

export default function PublicStorePage() {
    const params = useParams<{ slug: string }>();
    const { savedCouponsByStore, saveCouponForStore } = useCart();
    const [data, setData] = useState<TiendaPublicStoreResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState<'products' | 'deals' | 'reviews'>('products');
    const [selectedCategory, setSelectedCategory] = useState('');
    const [selectedCollectionId, setSelectedCollectionId] = useState('');
    const [collectionProducts, setCollectionProducts] = useState<TiendaProductCardView[] | null>(null);
    const [search, setSearch] = useState('');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!params?.slug) return;
        void tiendasFetch<TiendaPublicStoreResponse>(`/api/public/tiendas/stores/${encodeURIComponent(params.slug)}`).then((res) => {
            if (res.ok && res.data) setData(res.data);
            setLoading(false);
        });
    }, [params?.slug]);

    const storeCategories = useMemo(() => {
        if (!data) return [];
        const map = new Map<string, string>();
        for (const p of data.products) {
            if (p.categorySlug && p.categoryName) map.set(p.categorySlug, p.categoryName);
        }
        return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
    }, [data]);

    useEffect(() => {
        if (!params?.slug || !selectedCollectionId) {
            setCollectionProducts(null);
            return;
        }
        void tiendasFetch<TiendasProductsSearchResponse>(
            `/api/public/tiendas/products?store=${encodeURIComponent(params.slug)}&collectionId=${encodeURIComponent(selectedCollectionId)}&pageSize=48`,
        ).then((res) => {
            if (res.ok && res.data) setCollectionProducts(res.data.items);
        });
    }, [params?.slug, selectedCollectionId]);

    const filteredProducts = useMemo(() => {
        if (!data) return [];
        const baseList = collectionProducts ?? data.products;
        const term = search.trim().toLowerCase();
        return baseList.filter((p) => {
            if (tab === 'deals' && !(p.compareAtPriceClp && p.compareAtPriceClp > p.priceClp)) return false;
            if (selectedCategory && p.categorySlug !== selectedCategory) return false;
            if (term && !p.title.toLowerCase().includes(term)) return false;
            return true;
        });
    }, [collectionProducts, data, search, selectedCategory, tab]);

    const handleShare = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            /* ignore */
        }
    };

    if (loading) {
        return (
            <>
                <Header />
                <main className="flex-1 bg-(--bg-canvas) py-10">
                    <div className="container-app">
                        <div className="h-64 animate-pulse rounded-2xl bg-(--surface)" />
                    </div>
                </main>
                <Footer />
            </>
        );
    }

    if (!data?.store) {
        return (
            <>
                <Header />
                <main className="flex-1 bg-(--bg-canvas) py-16">
                    <div className="mx-auto max-w-xl rounded-2xl border border-(--border) bg-(--surface) p-10 text-center">
                        <h1 className="type-page-title mb-2">Tienda no encontrada</h1>
                        <p className="mb-5 text-sm text-(--fg-muted)">Revisa el enlace o explora otras tiendas oficiales.</p>
                        <Link href="/tiendas" className="inline-flex h-10 items-center rounded-xl bg-(--button-primary-bg) px-5 text-xs font-bold text-(--accent-contrast)">
                            Ver Tiendas Oficiales
                        </Link>
                    </div>
                </main>
                <Footer />
            </>
        );
    }

    const { store, reviews } = data;
    const dealsCount = data.products.filter((p) => p.compareAtPriceClp && p.compareAtPriceClp > p.priceClp).length;

    return (
        <>
            <Header />
            <main className="flex-1 bg-(--bg-canvas) pb-14">
                {/* Portada oficial estilo Tienda Oficial Mercado Libre */}
                <section className="container-app pt-5">
                    <div className="overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-xs">
                        <div className="relative h-32 bg-linear-to-r from-[#24124D] via-[#4B34B8] to-[#7859FF] sm:h-40">
                            {store.bannerUrl ? (
                                <MediaImage src={store.bannerUrl} alt={store.displayName} className="h-full w-full object-cover" />
                            ) : (
                                <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_20%,rgba(255,255,255,0.22),transparent_55%)]" />
                            )}
                        </div>

                        <div className="relative px-5 pt-11 pb-5 sm:px-7 sm:pt-4">
                            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                                    <div className="absolute -top-9 left-5 flex h-18 w-18 items-center justify-center overflow-hidden rounded-2xl border-4 border-(--surface) bg-(--surface) text-xl font-bold text-(--accent-ink) shadow-md sm:static sm:-mt-12 sm:h-22 sm:w-22">
                                        {store.logoUrl ? (
                                            <MediaImage src={store.logoUrl} alt={store.displayName} className="h-full w-full object-cover" />
                                        ) : (
                                            <span>{store.displayName.slice(0, 2).toUpperCase()}</span>
                                        )}
                                    </div>

                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h1 className="type-page-title text-(--fg)">
                                                {store.displayName}
                                            </h1>
                                            {store.isVerified ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-(--button-primary-bg) px-2.5 py-0.5 text-xs font-bold text-(--accent-contrast)">
                                                    <IconShieldCheck size={13} /> Tienda Oficial Verificada
                                                    {store.verifiedTaxIdMasked ? ` · RUT ${store.verifiedTaxIdMasked}` : ''}
                                                </span>
                                            ) : null}
                                        </div>
                                        {store.bio ? (
                                            <p className="mt-1 max-w-2xl text-xs leading-5 text-(--fg-muted) sm:text-sm">{store.bio}</p>
                                        ) : null}
                                        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-(--fg-muted)">
                                            {store.communeName || store.regionName ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <IconMapPin size={14} className="text-(--accent-ink)" />
                                                    {[store.communeName, store.regionName].filter(Boolean).join(', ')}
                                                </span>
                                            ) : null}
                                            {store.shippingConfig.freeShippingOverClp != null ? (
                                                <span className="inline-flex items-center gap-1 font-semibold text-success">
                                                    <IconTruck size={14} />
                                                    Envío gratis desde {formatClp(store.shippingConfig.freeShippingOverClp)}
                                                </span>
                                            ) : null}
                                            <span className="inline-flex items-center gap-1 font-semibold text-(--fg)">
                                                <IconStarFilled size={13} className="text-rating" />
                                                {store.ratingCount > 0 ? `${store.ratingAvg.toFixed(1)} (${store.ratingCount} opiniones)` : '5.0'}
                                                {' · '}+{store.completedOrdersCount} ventas entregadas
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleShare}
                                    className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-xl border border-(--border) bg-(--bg-subtle) px-3.5 text-xs font-bold text-(--fg) hover:border-(--accent) sm:self-center"
                                >
                                    <IconShare size={14} />
                                    {copied ? 'Enlace copiado' : 'Compartir vitrina'}
                                </button>
                            </div>

                            {/* Cupones activos reales de esta vitrina */}
                            {store.activeCoupons?.length ? (
                                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-(--border)/70 pt-3.5">
                                    <span className="text-xs font-bold text-(--fg-muted)">Cupones directos disponibles:</span>
                                    {store.activeCoupons.map((cp) => {
                                        const active = savedCouponsByStore[store.id] === cp.code;
                                        return (
                                            <button
                                                key={cp.code}
                                                type="button"
                                                onClick={() => saveCouponForStore(store.id, cp.code)}
                                                className={`inline-flex items-center gap-1.5 rounded-xl border border-dashed px-3 py-1.5 text-xs font-bold transition-colors ${
                                                    active
                                                        ? 'border-success-border bg-success-subtle text-success'
                                                        : 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink) hover:bg-(--accent-subtle)'
                                                }`}
                                            >
                                                <IconTicket size={14} />
                                                <span>
                                                    {cp.code}:{' '}
                                                    {cp.discountType === 'percent'
                                                        ? `${cp.discountValue}% dcto.`
                                                        : `${formatClp(cp.discountValue)} dcto.`}
                                                </span>
                                                <span className="ml-1 font-bold">
                                                    {active ? (
                                                        <span className="inline-flex items-center gap-0.5">
                                                            <IconCheck size={13} /> Activado
                                                        </span>
                                                    ) : (
                                                        '· Activar'
                                                    )}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : null}
                        </div>
                    </div>
                </section>

                {/* Barra de navegación interna de la tienda */}
                <section className="container-app mt-6">
                    <div className="mb-5 flex flex-col justify-between gap-3 rounded-2xl border border-(--border) bg-(--surface) p-3.5 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setTab('products')}
                                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                    tab === 'products' ? 'bg-(--button-primary-bg) text-(--accent-contrast)' : 'text-(--fg-muted) hover:bg-(--bg-subtle)'
                                }`}
                            >
                                Todos ({data.products.length})
                            </button>
                            {dealsCount > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setTab('deals')}
                                    className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                        tab === 'deals' ? 'bg-(--button-primary-bg) text-(--accent-contrast)' : 'text-(--fg-muted) hover:bg-(--bg-subtle)'
                                    }`}
                                >
                                    <IconBolt size={13} /> Ofertas ({dealsCount})
                                </button>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => setTab('reviews')}
                                className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                    tab === 'reviews' ? 'bg-(--button-primary-bg) text-(--accent-contrast)' : 'text-(--fg-muted) hover:bg-(--bg-subtle)'
                                }`}
                            >
                                Opiniones ({reviews.length})
                            </button>

                            {tab !== 'reviews' && data.collections.length > 0 ? (
                                <select aria-label="Colección"
                                    value={selectedCollectionId}
                                    onChange={(e) => setSelectedCollectionId(e.target.value)}
                                    className="form-select ml-1 h-8 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-semibold text-(--fg)"
                                >
                                    <option value="">Todas las colecciones</option>
                                    {data.collections.map((col) => (
                                        <option key={col.id} value={col.id}>
                                            {col.name}
                                        </option>
                                    ))}
                                </select>
                            ) : null}

                            {tab !== 'reviews' && storeCategories.length > 1 ? (
                                <select aria-label="Línea de productos"
                                    value={selectedCategory}
                                    onChange={(e) => setSelectedCategory(e.target.value)}
                                    className="form-select ml-1 h-8 rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-semibold text-(--fg)"
                                >
                                    <option value="">Todas las líneas</option>
                                    {storeCategories.map((c) => (
                                        <option key={c.slug} value={c.slug}>
                                            {c.name}
                                        </option>
                                    ))}
                                </select>
                            ) : null}
                        </div>

                        {tab !== 'reviews' ? (
                            <div className="relative w-full sm:w-72">
                                <IconSearch size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--fg-muted)" />
                                <input
                                    type="search"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder={`Buscar dentro de ${store.displayName}…`}
                                    className="h-9 w-full rounded-xl border border-(--border) bg-(--bg) pr-3 pl-9 text-xs outline-none focus:border-(--accent)"
                                />
                            </div>
                        ) : null}
                    </div>

                    {tab !== 'reviews' ? (
                        filteredProducts.length ? (
                            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                {filteredProducts.map((p) => (
                                    <ProductCard key={p.id} product={p} variant={tab === 'deals' ? 'deal' : 'default'} />
                                ))}
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-(--border) bg-(--surface) p-12 text-center text-sm text-(--fg-muted)">
                                <IconShoppingBag size={32} className="mx-auto mb-2" />
                                No encontramos productos con ese filtro en esta tienda.
                            </div>
                        )
                    ) : reviews.length ? (
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                            {reviews.map((rev) => (
                                <div key={rev.id} className="rounded-2xl border border-(--border) bg-(--surface) p-4">
                                    <div className="mb-2 flex items-center justify-between text-xs">
                                        <span className="font-bold text-(--fg)">{rev.buyerName} · Compra verificada</span>
                                        <span className="inline-flex items-center gap-0.5 font-bold text-warning">
                                            <IconStarFilled size={13} /> {rev.rating}.0
                                        </span>
                                    </div>
                                    <p className="text-xs leading-5 text-(--fg-muted)">
                                        {rev.comment || 'Excelente experiencia de compra.'}
                                    </p>
                                    {rev.sellerReply ? (
                                        <p className="mt-2 border-l-2 border-(--accent) pl-2.5 text-2xs text-(--fg-muted)">
                                            <strong className="text-(--fg)">Respuesta de {store.displayName}:</strong> {rev.sellerReply}
                                        </p>
                                    ) : null}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-10 text-center text-sm text-(--fg-muted)">
                            <IconBuildingStore size={28} className="mx-auto mb-2" />
                            Solo los compradores verificados que reciben su pedido pueden calificar.
                        </div>
                    )}
                </section>
            </main>
            <Footer />
        </>
    );
}

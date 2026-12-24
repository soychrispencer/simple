'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { IconChevronDown, IconSearch, IconShare3, IconTicket } from '@tabler/icons-react';
import type { TiendaProductCardView } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { StoreFrame } from '@/components/layout/store-frame';
import { ProductGrid } from '@/components/public/product-card';
import { ReviewCard } from '@/components/public/review-card';
import { useCart } from '@/context/cart-context';
import { couponLabel, formatClp } from '@/lib/format';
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
        const url = window.location.href;
        if (navigator.share) {
            await navigator.share({ title: data?.store.displayName, url }).catch(() => undefined);
            return;
        }
        await navigator.clipboard.writeText(url).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        }).catch(() => window.prompt('Copia este enlace:', url));
    };

    if (loading) {
        return (
            <StoreFrame>
                <div className="container-app grid gap-4 pt-3 pb-16 lg:pt-8" aria-hidden>
                    <div className="simple-photo h-56 animate-pulse lg:h-80" />
                    <ProductGrid products={[]} loading />
                </div>
            </StoreFrame>
        );
    }

    if (!data?.store) {
        return (
            <StoreFrame>
                <div className="container-app grid justify-items-start gap-3 pt-3 pb-16 lg:pt-8">
                    <h1 className="type-page-title">No encontramos esta tienda</h1>
                    <p className="text-(--fg-muted)">Revisa el enlace o mira las demás.</p>
                    <Link href="/tiendas" className="simple-chip simple-chip--ink mt-2">Ver tiendas</Link>
                </div>
            </StoreFrame>
        );
    }

    const { store, reviews } = data;
    const dealsCount = data.products.filter((item) => item.compareAtPriceClp && item.compareAtPriceClp > item.priceClp).length;
    const place = [store.communeName, store.regionName].filter(Boolean).join(', ');
    const facts = [
        store.ratingCount > 0 ? { value: store.ratingAvg.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), label: `nota, ${store.ratingCount} ${store.ratingCount === 1 ? 'opinión' : 'opiniones'}` } : null,
        { value: store.completedOrdersCount.toLocaleString('es-CL'), label: store.completedOrdersCount === 1 ? 'entrega' : 'entregas' },
        store.shippingConfig.shippingEnabled && store.shippingConfig.freeShippingOverClp != null
            ? { value: formatClp(store.shippingConfig.freeShippingOverClp), label: 'y el envío es gratis' }
            : null,
    ].filter((item): item is { value: string; label: string } => item !== null);
    const tabs = [
        { id: 'products' as const, label: 'Productos', count: data.products.length },
        { id: 'deals' as const, label: 'Ofertas', count: dealsCount },
        { id: 'reviews' as const, label: 'Opiniones', count: reviews.length },
    ].filter((item) => item.id === 'products' || item.count > 0);

    return (
        <StoreFrame>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-6 pt-3 pb-12 lg:pt-8">
                <div className="simple-photo h-56 lg:h-80">
                    {store.bannerUrl
                        ? <MediaImage src={store.bannerUrl} alt="" className="size-full object-cover" />
                        : <div className="simple-listing__empty"><BrandIcon appId="simpletiendas" size="xl" variant="ghost" /></div>}
                    <div className="simple-photo__actions">
                        <button type="button" onClick={() => void handleShare()} className="simple-round" aria-label="Compartir"><IconShare3 size={20} /></button>
                    </div>
                    {copied ? <span className="simple-listing__toast" role="status">Enlace copiado</span> : null}
                </div>

                <header className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_28rem] lg:items-end lg:gap-10">
                    <div className="grid gap-3">
                        <div className="flex items-center gap-4">
                            {store.logoUrl ? <MediaImage src={store.logoUrl} alt="" className="size-16 shrink-0 rounded-full object-cover" /> : null}
                            <div className="min-w-0">
                                <h1 className="type-page-title">{store.displayName}</h1>
                                <p className="mt-1 text-(--fg-muted)">{[place, store.isVerified ? 'RUT verificado' : null].filter(Boolean).join('. ')}</p>
                            </div>
                        </div>
                        {store.bio ? <p className="max-w-[60ch] text-(--fg-secondary)">{store.bio}</p> : null}
                    </div>
                    <dl className="simple-facts">
                        {facts.map((fact) => (
                            <div key={fact.label} className="simple-stat flex-col-reverse justify-end">
                                <dt className="simple-stat__label">{fact.label}</dt>
                                <dd className="simple-stat__value">{fact.value}</dd>
                            </div>
                        ))}
                    </dl>
                </header>

                {store.activeCoupons?.map((coupon) => {
                    const active = savedCouponsByStore[store.id] === coupon.code;
                    return (
                        <div key={coupon.code} className="simple-notice">
                            <span className="flex min-w-0 items-center gap-3">
                                <IconTicket size={22} className="shrink-0" aria-hidden />
                                <span>
                                    <span className="block font-semibold">{couponLabel(coupon)}</span>
                                    {coupon.minOrderClp > 0 ? <span className="block text-sm text-(--fg-muted)">En compras desde {formatClp(coupon.minOrderClp)}</span> : null}
                                </span>
                            </span>
                            <button type="button" className="simple-chip simple-chip--soft" aria-pressed={active} onClick={() => saveCouponForStore(store.id, active ? '' : coupon.code)}>{active ? 'Listo para usar' : 'Usar cupón'}</button>
                        </div>
                    );
                })}

                <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                    <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)">
                        {tabs.map(({ id, label, count }) => (
                            <button key={id} type="button" className="simple-chip" aria-pressed={tab === id} onClick={() => setTab(id)}>{label} <span className="simple-chip__count">{count}</span></button>
                        ))}
                        {tab !== 'reviews' && data.collections.length > 0 ? (
                            <label className="simple-chip">
                                <select value={selectedCollectionId} onChange={(event) => setSelectedCollectionId(event.target.value)} className="cursor-pointer appearance-none bg-transparent outline-none" aria-label="Colección">
                                    <option value="">Todas las colecciones</option>
                                    {data.collections.map((collection) => <option key={collection.id} value={collection.id}>{collection.name}</option>)}
                                </select>
                                <IconChevronDown size={16} className="pointer-events-none shrink-0" aria-hidden />
                            </label>
                        ) : null}
                        {tab !== 'reviews' && storeCategories.length > 1 ? (
                            <label className="simple-chip">
                                <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="cursor-pointer appearance-none bg-transparent outline-none" aria-label="Categoría">
                                    <option value="">Todas las categorías</option>
                                    {storeCategories.map((category) => <option key={category.slug} value={category.slug}>{category.name}</option>)}
                                </select>
                                <IconChevronDown size={16} className="pointer-events-none shrink-0" aria-hidden />
                            </label>
                        ) : null}
                    </div>

                    {tab === 'reviews' ? (
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{reviews.map((review) => <ReviewCard key={review.id} review={review} />)}</div>
                    ) : (
                        <>
                            {data.products.length > 8 ? (
                                <label className="simple-search">
                                    <IconSearch size={20} className="shrink-0" aria-hidden />
                                    <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar en esta tienda" aria-label="Buscar en esta tienda" />
                                </label>
                            ) : null}
                            {filteredProducts.length > 0
                                ? <ProductGrid products={filteredProducts} />
                                : <p className="simple-card p-6 text-(--fg-muted)">{data.products.length > 0 ? 'Nada con ese filtro.' : 'Esta tienda aún no publica productos.'}</p>}
                        </>
                    )}
                </section>
            </div>
        </StoreFrame>
    );
}

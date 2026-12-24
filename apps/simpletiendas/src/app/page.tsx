'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import { ListingRow, MarketplaceHomeClosing } from '@simple/ui/marketplace';
import { StoreFrame } from '@/components/layout/store-frame';
import { DeliveryPicker } from '@/components/public/delivery-picker';
import { ProductCard, ProductGrid } from '@/components/public/product-card';
import { ProductSearch } from '@/components/public/product-search';
import { StoreCard } from '@/components/public/store-card';
import { useCart } from '@/context/cart-context';
import { tiendasFetch, type TiendasHomeResponse } from '@/lib/tiendas-api';

const COVER_PHOTOS = [
    { src: '/demo/audifonos-anc.jpg', alt: 'Audífonos' },
    { src: '/demo/cafetera-moka.jpg', alt: 'Cafetera italiana' },
    { src: '/demo/mochila-urbana.jpg', alt: 'Mochila' },
    { src: '/demo/zapatillas-trail.jpg', alt: 'Zapatillas' },
];

const FEED_FILTERS = [
    { id: 'all', label: 'Lo nuevo' },
    { id: 'sold', label: 'Más vendidos' },
    { id: 'shipping', label: 'Envío gratis' },
    { id: 'price', label: 'Hasta $30.000' },
] as const;

type FeedFilter = (typeof FEED_FILTERS)[number]['id'];

export default function SimpleTiendasHomePage() {
    const { recentlyViewed } = useCart();
    const [home, setHome] = useState<TiendasHomeResponse | null>(null);
    const [failed, setFailed] = useState(false);
    const [feed, setFeed] = useState<FeedFilter>('all');

    useEffect(() => {
        void tiendasFetch<TiendasHomeResponse>('/api/public/tiendas/home').then((res) => {
            if (res.data) setHome(res.data);
            else setFailed(true);
        });
    }, []);

    const categories = (home?.categories ?? []).filter((category) => (category.productCount ?? 0) > 0);
    const feeds = useMemo<Record<FeedFilter, TiendasHomeResponse['latestProducts']>>(() => {
        const latest = home?.latestProducts ?? [];
        return {
            all: latest,
            sold: home?.bestSellers ?? [],
            shipping: latest.filter((product) => product.freeShippingEligible),
            price: home?.under30kProducts ?? [],
        };
    }, [home]);
    const visibleFilters = FEED_FILTERS.filter(({ id }) => id === 'all' || feeds[id].length > 0);

    return (
        <StoreFrame>
            <div className="container-app simple-enter grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-10 lg:gap-6 lg:pt-8 lg:pb-16">
                <h1 className="type-hero-title max-w-[12ch] lg:max-w-none">Compra directo a la tienda</h1>

                <div className="relative z-20">
                    <div className="simple-cover bg-[#ececed]!">
                        <div className="simple-cover__slide bottom-14! grid h-auto! grid-cols-2 lg:bottom-0! lg:grid-cols-4" data-active>
                            {COVER_PHOTOS.map(({ src, alt }, index) => (
                                <div key={src} className={`relative ${index > 1 ? 'hidden lg:block' : ''}`}>
                                    <Image src={src} alt={alt} fill priority={index < 2} sizes="(max-width: 1023px) 50vw, 25vw" />
                                </div>
                            ))}
                        </div>
                    </div>
                    <ProductSearch className="absolute! inset-x-2.5 bottom-2.5 lg:right-auto lg:bottom-6 lg:left-6 lg:w-[42rem]" />
                </div>

                {categories.length > 0 ? (
                    <nav className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" aria-label="Categorías">
                        {categories.map((category) => (
                            <Link key={category.id} href={`/explorar?category=${encodeURIComponent(category.slug)}`} className="simple-chip">{category.name}</Link>
                        ))}
                    </nav>
                ) : null}

                <DeliveryPicker />

                {home?.dealsProducts.length ? (
                    <ListingRow title="Ofertas" href="/explorar?deals=true" linkLabel="Ver todas">
                        {home.dealsProducts.map((product) => <ProductCard key={product.id} product={product} />)}
                    </ListingRow>
                ) : null}

                <section className="grid grid-cols-[minmax(0,1fr)] gap-4 pt-4">
                    <div className="flex items-center justify-between gap-3">
                        <h2 className="type-section-title">Productos</h2>
                        <Link href="/explorar" className="simple-link">Ver todos <IconArrowRight size={18} aria-hidden /></Link>
                    </div>
                    {visibleFilters.length > 1 ? (
                        <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" role="group" aria-label="Qué productos mostrar">
                            {visibleFilters.map(({ id, label }) => (
                                <button key={id} type="button" className="simple-chip" aria-pressed={feed === id} onClick={() => setFeed(id)}>{label}</button>
                            ))}
                        </div>
                    ) : null}
                    {failed ? (
                        <p className="simple-notice simple-notice--error">No pudimos cargar los productos. Recarga la página en un momento.</p>
                    ) : home && feeds.all.length === 0 ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">Pronto habrá productos aquí</p>
                            <p className="text-(--fg-muted)">Si tienes una tienda, puedes ser de las primeras.</p>
                            <Link href="/vender" className="simple-chip simple-chip--ink mt-2">Abrir mi tienda</Link>
                        </div>
                    ) : (
                        <ProductGrid products={feeds[feed].slice(0, 12)} loading={!home} />
                    )}
                </section>

                {home?.featuredStores.length ? (
                    <div className="pt-4">
                        <ListingRow title="Tiendas" href="/tiendas" linkLabel="Ver todas">
                            {home.featuredStores.map((store) => <StoreCard key={store.id} store={store} />)}
                        </ListingRow>
                    </div>
                ) : null}

                {recentlyViewed.length > 0 ? (
                    <div className="pt-4">
                        <ListingRow title="Viste hace poco" href="/explorar" linkLabel="Seguir viendo">
                            {recentlyViewed.map((product) => <ProductCard key={product.id} product={product} />)}
                        </ListingRow>
                    </div>
                ) : null}
            </div>

            <MarketplaceHomeClosing
                title="Vende y recibe todo lo que cobras"
                text="Abre tu tienda gratis con hasta 10 productos. No cobramos comisión por venta."
                actionLabel="Abrir mi tienda"
                actionHref="/vender"
                reasons={[
                    { title: 'El pago llega a ti', text: 'Directo a tu Mercado Pago o a tu cuenta bancaria.' },
                    { title: 'Compradores verificados', text: 'Cada compra se hace con una cuenta confirmada.' },
                    { title: 'Tú defines el envío', text: 'Tarifa por zona, envío gratis desde un monto o retiro.' },
                ]}
            />
        </StoreFrame>
    );
}

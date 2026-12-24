'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
    IconArrowRight,
    IconBabyCarriage,
    IconBuildingStore,
    IconCheck,
    IconCoffee,
    IconCreditCard,
    IconDeviceLaptop,
    IconHome,
    IconMapPin,
    IconPaw,
    IconShieldCheck,
    IconShirt,
    IconShoppingBag,
    IconSparkles,
    IconStarFilled,
    IconTent,
    IconTicket,
    IconTool,
    IconTruck,
} from '@tabler/icons-react';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ProductCard } from '@/components/public/product-card';
import { OfficialStoreCard } from '@/components/public/official-store-card';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type TiendasHomeResponse } from '@/lib/tiendas-api';

function getCategoryIcon(slug: string) {
    switch (slug) {
        case 'tecnologia':
            return IconDeviceLaptop;
        case 'hogar-y-deco':
            return IconHome;
        case 'gourmet-y-despensa':
            return IconCoffee;
        case 'moda-y-calzado':
            return IconShirt;
        case 'deportes-y-outdoor':
            return IconTent;
        case 'belleza-y-cuidado':
            return IconSparkles;
        case 'herramientas':
            return IconTool;
        case 'mascotas':
            return IconPaw;
        case 'infantil-y-juguetes':
            return IconBabyCarriage;
        default:
            return IconShoppingBag;
    }
}

export default function SimpleTiendasHomePage() {
    const [home, setHome] = useState<TiendasHomeResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [activeStoreIdx, setActiveStoreIdx] = useState(0);
    const [feedTab, setFeedTab] = useState<'all' | 'free_shipping' | 'under30k' | 'tech' | 'home'>('all');

    const {
        recentlyViewed,
        deliveryLocation,
        savedCouponsByStore,
        saveCouponForStore,
    } = useCart();

    useEffect(() => {
        void tiendasFetch<TiendasHomeResponse>('/api/public/tiendas/home').then((res) => {
            if (res.ok && res.data) setHome(res.data);
            setLoading(false);
        });
    }, []);

    const featuredStores = home?.featuredStores ?? [];
    const activeHeroStore = featuredStores[activeStoreIdx] ?? featuredStores[0] ?? null;
    const activeStoreCoupon = activeHeroStore?.activeCoupons?.[0] ?? null;
    const isHeroCouponSaved = Boolean(
        activeHeroStore && activeStoreCoupon && savedCouponsByStore[activeHeroStore.id] === activeStoreCoupon.code,
    );

    const totalCatalogProducts = useMemo(
        () => (home?.categories ?? []).reduce((sum, c) => sum + (c.productCount ?? 0), 0),
        [home?.categories],
    );

    const tabbedProducts = useMemo(() => {
        const latest = home?.latestProducts ?? [];
        if (feedTab === 'free_shipping') return latest.filter((p) => p.freeShippingEligible);
        if (feedTab === 'under30k') {
            return home?.under30kProducts?.length
                ? home.under30kProducts
                : latest.filter((p) => p.priceClp <= 30000);
        }
        if (feedTab === 'tech') return latest.filter((p) => p.categorySlug === 'tecnologia');
        if (feedTab === 'home') {
            return latest.filter(
                (p) => p.categorySlug === 'hogar-y-deco' || p.categorySlug === 'gourmet-y-despensa',
            );
        }
        return latest;
    }, [feedTab, home]);

    return (
        <>
            <Header />
            <main className="flex-1 bg-(--bg-canvas) pb-16">
                {/* 1. HERO IDENTIDAD PROPIA SIMPLETIENDAS: Comercio Directo + Explorador Vivo de Vitrinas */}
                <section className="border-b border-(--border) bg-(--surface)">
                    <div className="container-app py-6 sm:py-8">
                        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
                            {/* Panel Editorial Simple (7 cols) */}
                            <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-(--border) bg-(--surface) p-6 sm:p-8 lg:col-span-7">
                                <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-(--signal-soft) blur-3xl"
                                />
                                <div className="relative">
                                    <div className="mb-4 flex flex-wrap items-center gap-2">
                                        <span className="inline-flex items-center gap-1.5 rounded-full bg-(--signal) px-3 py-1 text-2xs font-bold text-(--signal-contrast)">
                                            <IconShoppingBag size={13} /> 0% comisión · Comercio Directo
                                        </span>
                                        <span className="inline-flex items-center gap-1 rounded-full border border-(--signal-border) bg-(--signal-soft) px-3 py-1 text-2xs font-bold text-(--signal-ink)">
                                            <IconShieldCheck size={13} />
                                            Pago directo a cada tienda
                                        </span>
                                    </div>

                                    <h1 className="type-public-title max-w-xl text-(--fg)">
                                        Compra directo a vitrinas chilenas,{' '}
                                        <span className="text-(--accent-ink)">sin comisión por venta.</span>
                                    </h1>

                                    <p className="mt-3 max-w-xl text-xs leading-5.5 text-(--fg-muted) sm:text-sm">
                                        En SimpleTiendas no inflamos los precios con comisiones por venta. Pagas directo a cada marca verificada con despacho calculado en tiempo real hacia{' '}
                                        <strong className="text-(--fg)">{deliveryLocation.communeName}</strong> o retiro presencial.
                                    </p>

                                    {/* Accesos rápidos funcionales a búsquedas reales */}
                                    <div className="mt-5 flex flex-wrap gap-2">
                                        <Link
                                            href="/explorar"
                                            className="inline-flex h-10 items-center gap-2 rounded-button bg-(--button-primary-bg) px-5 text-xs font-bold text-(--accent-contrast) shadow-xs transition-opacity hover:opacity-95 sm:text-sm"
                                        >
                                            Explorar catálogo{totalCatalogProducts ? ` (${totalCatalogProducts})` : ''} <IconArrowRight size={15} />
                                        </Link>
                                        <Link
                                            href="/explorar?deals=true"
                                            className="inline-flex h-10 items-center gap-1.5 rounded-button border border-(--border) bg-(--surface) px-4 text-xs font-bold text-(--fg) transition-colors hover:border-(--accent) hover:text-(--accent-ink) sm:text-sm"
                                        >
                                            Oportunidades directas
                                        </Link>
                                        <Link
                                            href={`/explorar?regionId=${encodeURIComponent(deliveryLocation.regionId)}&pickup=true`}
                                            className="inline-flex h-10 items-center gap-1.5 rounded-button border border-(--border) bg-(--surface) px-4 text-xs font-semibold text-(--fg-muted) transition-colors hover:border-(--accent) hover:text-(--fg)"
                                        >
                                            <IconMapPin size={14} className="text-(--accent-ink)" />
                                            Retiro en mi región
                                        </Link>
                                    </div>
                                </div>

                                {/* Indicadores reales del ecosistema */}
                                <div className="mt-7 grid grid-cols-3 gap-3 border-t border-(--border)/80 pt-4 text-xs">
                                    <div>
                                        <p className="text-base font-bold text-(--fg) sm:text-lg">$0 CLP</p>
                                        <p className="text-2xs text-(--fg-muted)">Comisión por compra</p>
                                    </div>
                                    <div>
                                        <p className="text-base font-bold text-(--fg) sm:text-lg">
                                            {featuredStores.length > 0 ? `${featuredStores.length} vitrinas` : 'Vitrinas'}
                                        </p>
                                        <p className="text-2xs text-(--fg-muted)">RUT verificado en Chile</p>
                                    </div>
                                    <div>
                                        <p className="text-base font-bold text-(--signal-ink) sm:text-lg">Antifraude</p>
                                        <p className="text-2xs text-(--fg-muted)">Cuentas verificadas para comprar</p>
                                    </div>
                                </div>
                            </div>

                            {/* Selector Interactivo "Vitrina en Vivo" (5 cols — 100% datos reales de BD) */}
                            <div className="flex flex-col justify-between rounded-3xl border border-(--border) bg-(--bg-subtle)/55 p-5 lg:col-span-5">
                                <div>
                                    <div className="mb-3 flex items-center justify-between gap-2">
                                        <span className="text-2xs font-bold tracking-wider text-(--fg-muted) uppercase">
                                            Vitrinas destacadas
                                        </span>
                                        <Link href="/tiendas" className="text-xs font-bold text-(--accent-ink) hover:underline">
                                            Directorio completo →
                                        </Link>
                                    </div>

                                    {/* Pestañas interactivas de tiendas reales */}
                                    {featuredStores.length > 0 ? (
                                        <>
                                            <div className="no-scrollbar mb-3.5 flex gap-1.5 overflow-x-auto pb-1">
                                                {featuredStores.slice(0, 4).map((st, idx) => {
                                                    const active = idx === activeStoreIdx;
                                                    return (
                                                        <button
                                                            key={st.id}
                                                            type="button"
                                                            onClick={() => setActiveStoreIdx(idx)}
                                                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-button border px-3 py-1.5 text-xs font-bold transition-all ${
                                                                active
                                                                    ? 'border-(--accent) bg-(--surface) text-(--accent-ink) shadow-2xs'
                                                                    : 'border-transparent bg-(--surface)/50 text-(--fg-muted) hover:text-(--fg)'
                                                            }`}
                                                        >
                                                            <span>{st.displayName}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            {activeHeroStore ? (
                                                <div className="rounded-2xl border border-(--border) bg-(--surface) p-4 shadow-2xs">
                                                    <div className="flex items-center justify-between gap-3">
                                                        <Link
                                                            href={`/tienda/${activeHeroStore.slug}`}
                                                            className="flex min-w-0 items-center gap-2.5"
                                                        >
                                                            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-(--accent-subtle) text-xs font-bold text-(--accent-ink)">
                                                                {activeHeroStore.logoUrl ? (
                                                                    <MediaImage
                                                                        src={activeHeroStore.logoUrl}
                                                                        alt={activeHeroStore.displayName}
                                                                        className="h-full w-full object-cover"
                                                                    />
                                                                ) : (
                                                                    activeHeroStore.displayName.slice(0, 2).toUpperCase()
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="inline-flex items-center gap-1 truncate text-sm font-bold text-(--fg) hover:text-(--accent-ink)">
                                                                    <span>{activeHeroStore.displayName}</span>
                                                                    {activeHeroStore.isVerified ? (
                                                                        <IconShieldCheck size={15} className="shrink-0 text-(--accent-ink)" />
                                                                    ) : null}
                                                                </p>
                                                                <p className="truncate text-2xs text-(--fg-muted)">
                                                                    {activeHeroStore.communeName || 'Chile'}
                                                                    {activeHeroStore.verifiedTaxIdMasked
                                                                        ? ` · RUT ${activeHeroStore.verifiedTaxIdMasked}`
                                                                        : ''}
                                                                    {' · '}
                                                                    {activeHeroStore.completedOrdersCount} entregas
                                                                </p>
                                                            </div>
                                                        </Link>

                                                        {activeHeroStore.ratingCount > 0 ? (
                                                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-(--bg-subtle) px-2 py-1 text-xs font-bold">
                                                                <IconStarFilled size={12} className="text-rating" />
                                                                {activeHeroStore.ratingAvg.toFixed(1)}
                                                            </span>
                                                        ) : null}
                                                    </div>

                                                    {/* Cupón real en 1 clic si la tienda tiene uno */}
                                                    {activeStoreCoupon ? (
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                saveCouponForStore(activeHeroStore.id, activeStoreCoupon.code)
                                                            }
                                                            className={`mt-3 flex w-full items-center justify-between rounded-xl border border-dashed px-3 py-1.5 text-xs transition-colors ${
                                                                isHeroCouponSaved
                                                                    ? 'border-success-border bg-success-subtle text-success'
                                                                    : 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink) hover:bg-(--accent-subtle)'
                                                            }`}
                                                        >
                                                            <span className="flex min-w-0 items-center gap-1.5 font-bold">
                                                                <IconTicket size={14} className="shrink-0" />
                                                                <span className="truncate">
                                                                    {activeStoreCoupon.code} ·{' '}
                                                                {activeStoreCoupon.discountType === 'percent'
                                                                    ? `${activeStoreCoupon.discountValue}% dcto.`
                                                                    : `${formatClp(activeStoreCoupon.discountValue)} dcto.`}
                                                                </span>
                                                            </span>
                                                            <span className="inline-flex shrink-0 items-center gap-1 pl-2 font-bold">
                                                                {isHeroCouponSaved ? (
                                                                    <>
                                                                        <IconCheck size={13} /> Activado
                                                                    </>
                                                                ) : (
                                                                    'Activar'
                                                                )}
                                                            </span>
                                                        </button>
                                                    ) : null}

                                                    {/* Productos reales de esa vitrina */}
                                                    <div className="mt-3 grid grid-cols-3 gap-2.5">
                                                        {activeHeroStore.previewProducts.map((prod) => (
                                                            <Link
                                                                key={prod.id}
                                                                href={`/producto/${prod.slug}`}
                                                                className="group flex flex-col overflow-hidden rounded-xl border border-(--border) bg-(--bg-subtle)/50 p-1.5 transition hover:border-(--accent)"
                                                            >
                                                                <div className="aspect-square w-full overflow-hidden rounded-lg bg-(--bg-subtle)">
                                                                    {prod.primaryImageUrl ? (
                                                                        <MediaImage
                                                                            src={prod.primaryImageUrl}
                                                                            alt={prod.title}
                                                                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                                                        />
                                                                    ) : null}
                                                                </div>
                                                                <p className="mt-1.5 truncate text-2xs font-medium text-(--fg)">
                                                                    {prod.title}
                                                                </p>
                                                                <p className="text-xs font-bold text-(--fg)">
                                                                    {formatClp(prod.priceClp)}
                                                                </p>
                                                            </Link>
                                                        ))}
                                                    </div>
                                                </div>
                                            ) : null}
                                        </>
                                    ) : loading ? (
                                            <div className="h-56 animate-pulse rounded-2xl bg-(--surface)" />
                                        ) : (
                                            <div className="flex min-h-56 flex-col items-center justify-center rounded-2xl border border-(--border) bg-(--surface) p-6 text-center">
                                                <IconBuildingStore size={28} className="text-(--accent-ink)" />
                                                <p className="mt-3 text-sm font-bold text-(--fg)">Tu vitrina puede ser de las primeras</p>
                                                <p className="mt-1 max-w-xs text-xs text-(--fg-muted)">Crea tu tienda, publica tus productos y cobra directo.</p>
                                                <Link href="/vender" className="mt-4 text-xs font-bold text-(--accent-ink) hover:underline">
                                                    Crear mi tienda →
                                                </Link>
                                            </div>
                                    )}
                                </div>

                                {activeHeroStore ? (
                                    <Link
                                        href={`/tienda/${activeHeroStore.slug}`}
                                        className="mt-3 inline-flex items-center justify-between px-1 text-xs font-bold text-(--accent-ink) hover:underline"
                                    >
                                        <span>
                                            Ver los {activeHeroStore.productCount} productos de {activeHeroStore.displayName}
                                        </span>
                                        <IconArrowRight size={14} />
                                    </Link>
                                ) : null}
                            </div>
                        </div>
                    </div>
                </section>

                {/* 2. EXPLORADOR VISUAL DE RUBROS (con conteos reales desde PostgreSQL) */}
                {home?.categories?.length ? (
                    <section className="container-app mt-7">
                        <div className="mb-3.5 flex items-center justify-between">
                            <h2 className="text-base font-bold text-(--fg) sm:text-lg">Explora por rubro</h2>
                            <Link href="/explorar" className="text-xs font-bold text-(--accent-ink) hover:underline">
                                Ver todo el catálogo →
                            </Link>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 lg:grid-cols-10">
                            {home.categories.slice(0, 10).map((cat) => {
                                const CatIcon = getCategoryIcon(cat.slug);
                                return (
                                    <Link
                                        key={cat.id}
                                        href={`/explorar?category=${encodeURIComponent(cat.slug)}`}
                                        className="group flex flex-col items-center rounded-2xl border border-(--border) bg-(--surface) px-2 py-3.5 text-center transition hover:-translate-y-0.5 hover:border-(--accent)"
                                    >
                                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-(--accent-subtle) text-(--accent-ink) transition-colors group-hover:bg-(--accent) group-hover:text-white">
                                            <CatIcon size={21} stroke={1.8} />
                                        </span>
                                        <span className="mt-2 line-clamp-2 text-2xs leading-3.5 font-bold text-(--fg) group-hover:text-(--accent-ink)">
                                            {cat.name}
                                        </span>
                                        {typeof cat.productCount === 'number' && cat.productCount > 0 ? (
                                            <span className="mt-1 text-2xs text-(--fg-muted)">
                                                {cat.productCount} prod.
                                            </span>
                                        ) : null}
                                    </Link>
                                );
                            })}
                        </div>
                    </section>
                ) : null}

                {/* 3. OPORTUNIDADES A PRECIO DIRECTO (sin contadores falsos, ahorro real en CLP) */}
                <section className="container-app mt-8">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                        <div>
                            <h2 className="type-section-title text-(--fg)">
                                Oportunidades a precio directo
                            </h2>
                            <p className="text-xs text-(--fg-muted)">
                                Rebajas reales publicadas directamente por cada tienda al ahorrar comisiones de intermediación.
                            </p>
                        </div>
                        <Link
                            href="/explorar?deals=true"
                            className="inline-flex items-center gap-1 text-xs font-bold text-(--accent-ink) hover:underline sm:text-sm"
                        >
                            Ver todas las oportunidades <IconArrowRight size={15} />
                        </Link>
                    </div>

                    {loading ? (
                        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {[1, 2, 3, 4, 5].map((n) => (
                                <div key={n} className="aspect-[3/4] animate-pulse rounded-2xl bg-(--surface)" />
                            ))}
                        </div>
                    ) : home?.dealsProducts?.length ? (
                        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {home.dealsProducts.slice(0, 5).map((product) => (
                                <ProductCard key={product.id} product={product} />
                            ))}
                        </div>
                    ) : null}
                </section>

                {/* 4. VITRINAS CHILENAS VERIFICADAS */}
                {featuredStores.length > 0 ? (
                    <section className="container-app mt-10">
                        <div className="mb-4 flex items-end justify-between gap-3">
                            <div>
                                <h2 className="type-section-title text-(--fg)">
                                    Vitrinas chilenas verificadas
                                </h2>
                                <p className="text-xs text-(--fg-muted)">
                                    Identidad tributaria revisada, cupones directos activables en 1 clic y despacho trazable.
                                </p>
                            </div>
                            <Link
                                href="/tiendas"
                                className="inline-flex items-center gap-1 text-xs font-bold text-(--accent-ink) hover:underline sm:text-sm"
                            >
                                Ver todas las vitrinas <IconArrowRight size={15} />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {featuredStores.slice(0, 4).map((store, idx) => (
                                <OfficialStoreCard key={store.id} store={store} index={idx} />
                            ))}
                        </div>
                    </section>
                ) : null}

                {/* 5. TU RECORRIDO RECIENTE (Historial real de navegación local) */}
                {recentlyViewed.length > 0 ? (
                    <section className="container-app mt-10">
                        <div className="mb-4 flex items-center justify-between">
                            <div>
                                <h2 className="text-lg font-bold text-(--fg)">Tu recorrido reciente</h2>
                                <p className="text-xs text-(--fg-muted)">Productos que revisaste hace poco.</p>
                            </div>
                            <Link href="/explorar" className="text-xs font-bold text-(--accent-ink) hover:underline">
                                Ir al catálogo →
                            </Link>
                        </div>
                        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {recentlyViewed.slice(0, 5).map((product) => (
                                <ProductCard key={product.id} product={product} />
                            ))}
                        </div>
                    </section>
                ) : null}

                {/* 6. CATÁLOGO DIRECTO FILTRABLE EN VIVO */}
                <section className="container-app mt-10">
                    <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div>
                            <h2 className="type-section-title text-(--fg)">Catálogo en línea</h2>
                            <p className="text-xs text-(--fg-muted)">
                                Stock verificado en tiempo real · Tarifas calculadas hacia {deliveryLocation.communeName}.
                            </p>
                        </div>
                        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                            {[
                                { id: 'all', label: 'Todos' },
                                { id: 'free_shipping', label: 'Despacho gratis' },
                                { id: 'under30k', label: 'Hasta $30.000' },
                                { id: 'tech', label: 'Tecnología' },
                                { id: 'home', label: 'Hogar y Café' },
                            ].map((tab) => {
                                const active = feedTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setFeedTab(tab.id as typeof feedTab)}
                                        className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                                            active
                                                ? 'border-(--accent) bg-(--button-primary-bg) text-(--accent-contrast)'
                                                : 'border-(--border) bg-(--surface) text-(--fg-muted) hover:border-(--accent) hover:text-(--fg)'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {loading ? (
                        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                <div key={n} className="aspect-[3/4] animate-pulse rounded-2xl bg-(--surface)" />
                            ))}
                        </div>
                    ) : tabbedProducts.length ? (
                        <>
                            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                                {tabbedProducts.slice(0, 15).map((product) => (
                                    <ProductCard key={product.id} product={product} />
                                ))}
                            </div>
                            <div className="mt-7 text-center">
                                <Link
                                    href="/explorar"
                                    className="inline-flex h-11 items-center gap-2 rounded-button border border-(--border) bg-(--surface) px-6 text-sm font-bold text-(--fg) shadow-2xs transition-colors hover:border-(--accent) hover:text-(--accent-ink)"
                                >
                                    Abrir explorador con todos los filtros <IconArrowRight size={16} />
                                </Link>
                            </div>
                        </>
                    ) : null}
                </section>

                {/* 7. LOS 4 COMPROMISOS DE IDENTIDAD SIMPLETIENDAS */}
                <section className="container-app mt-12">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
                            <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-(--accent-subtle) text-(--accent-ink)">
                                <IconShoppingBag size={18} />
                            </span>
                            <h3 className="text-xs font-bold text-(--fg) sm:text-sm">0% comisión sobre el producto</h3>
                            <p className="mt-1 text-xs leading-5 text-(--fg-muted)">
                                Las tiendas pagan una suscripción fija opcional, así que no pagan comisión por cada venta.
                            </p>
                        </div>
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
                            <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-(--accent-subtle) text-(--accent-ink)">
                                <IconShieldCheck size={18} />
                            </span>
                            <h3 className="text-xs font-bold text-(--fg) sm:text-sm">Login verificado antifraude</h3>
                            <p className="mt-1 text-xs leading-5 text-(--fg-muted)">
                                Cero compras anónimas ni reseñas falsas: solo pedidos reales entregados pueden evaluar a una vitrina.
                            </p>
                        </div>
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
                            <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-(--accent-subtle) text-(--accent-ink)">
                                <IconCreditCard size={18} />
                            </span>
                            <h3 className="text-xs font-bold text-(--fg) sm:text-sm">Pago directo sin intermediarios</h3>
                            <p className="mt-1 text-xs leading-5 text-(--fg-muted)">
                                El dinero viaja directo al Mercado Pago o cuenta bancaria verificada de la tienda que te vende.
                            </p>
                        </div>
                        <div className="rounded-2xl border border-(--border) bg-(--surface) p-4">
                            <span className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl bg-(--accent-subtle) text-(--accent-ink)">
                                <IconTruck size={18} />
                            </span>
                            <h3 className="text-xs font-bold text-(--fg) sm:text-sm">Despacho real por región</h3>
                            <p className="mt-1 text-xs leading-5 text-(--fg-muted)">
                                Tarifa local, nacional o retiro presencial calculados de verdad según tu comuna en Chile.
                            </p>
                        </div>
                    </div>
                </section>

                {/* 8. INVITACIÓN A TIENDAS Y MARCAS CHILENAS */}
                <section className="container-app mt-8">
                    <div className="flex flex-col items-start justify-between gap-4 rounded-3xl border border-(--accent-border) bg-(--surface) p-6 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-4">
                            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-(--button-primary-bg) text-(--accent-contrast)">
                                <IconBuildingStore size={24} />
                            </span>
                            <div>
                                <h3 className="text-base font-bold text-(--fg) sm:text-lg">
                                    ¿Vendes en Chile? Abre tu vitrina con 0% comisión por venta
                                </h3>
                                <p className="mt-0.5 text-xs text-(--fg-muted) sm:text-sm">
                                    Empieza gratis con hasta 10 productos activos y recibe el 100% de cada venta directo en tu cuenta.
                                </p>
                            </div>
                        </div>
                        <Link
                            href="/vender"
                            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-button bg-(--button-primary-bg) px-5 text-xs font-bold text-(--accent-contrast) transition-opacity hover:opacity-95 sm:text-sm"
                        >
                            Ver planes para tiendas <IconArrowRight size={16} />
                        </Link>
                    </div>
                </section>
            </main>
            <Footer />
        </>
    );
}

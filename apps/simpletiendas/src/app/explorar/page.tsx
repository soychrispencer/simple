'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    IconAdjustmentsHorizontal,
    IconBolt,
    IconChevronLeft,
    IconChevronRight,
    IconMapPin,
    IconShieldCheck,
    IconShoppingBag,
    IconTruck,
    IconX,
} from '@tabler/icons-react';
import type { TiendaCategoryView, TiendaProductCardView } from '@simple/types';
import { LOCATION_REGIONS } from '@simple/utils';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { ProductCard } from '@/components/public/product-card';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type TiendasProductsSearchResponse } from '@/lib/tiendas-api';

function ToggleSwitch({
    checked,
    onChange,
    label,
    sublabel,
    icon,
}: {
    checked: boolean;
    onChange: () => void;
    label: string;
    sublabel?: string;
    icon?: React.ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onChange}
            className="flex w-full items-center justify-between gap-3 rounded-xl border border-(--border) bg-(--bg-subtle)/50 px-3 py-2.5 text-left transition-colors hover:border-(--accent-border)"
        >
            <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-(--fg)">
                    {icon}
                    <span>{label}</span>
                </div>
                {sublabel ? <p className="mt-0.5 text-2xs text-(--fg-muted)">{sublabel}</p> : null}
            </div>
            <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    checked ? 'bg-(--accent)' : 'bg-(--border)'
                }`}
            >
                <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        checked ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                />
            </span>
        </button>
    );
}

function ExplorarContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { deliveryLocation } = useCart();

    const [q, setQ] = useState(searchParams.get('q') ?? '');
    const [category, setCategory] = useState(searchParams.get('category') ?? '');
    const [condition, setCondition] = useState(searchParams.get('condition') ?? '');
    const [regionFilter, setRegionFilter] = useState(searchParams.get('regionId') ?? '');
    const [verifiedOnly, setVerifiedOnly] = useState(searchParams.get('verified') === 'true');
    const [freeShippingOnly, setFreeShippingOnly] = useState(searchParams.get('freeShipping') === 'true');
    const [pickupOnly, setPickupOnly] = useState(searchParams.get('pickup') === 'true');
    const [dealsOnly, setDealsOnly] = useState(searchParams.get('deals') === 'true');
    const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') ?? '');
    const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') ?? '');
    const [sort, setSort] = useState(searchParams.get('sort') ?? 'popular');
    const [page, setPage] = useState(() => Math.max(1, Number(searchParams.get('page') || '1') || 1));
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const lastSyncedQueryRef = useRef(searchParams.toString());

    // Sync state when URL searchParams change from header navigation
    useEffect(() => {
        const incoming = searchParams.toString();
        if (incoming === lastSyncedQueryRef.current) return;
        lastSyncedQueryRef.current = incoming;
        setQ(searchParams.get('q') ?? '');
        setCategory(searchParams.get('category') ?? '');
        setCondition(searchParams.get('condition') ?? '');
        setRegionFilter(searchParams.get('regionId') ?? '');
        setVerifiedOnly(searchParams.get('verified') === 'true');
        setFreeShippingOnly(searchParams.get('freeShipping') === 'true');
        setPickupOnly(searchParams.get('pickup') === 'true');
        setDealsOnly(searchParams.get('deals') === 'true');
        setMinPrice(searchParams.get('minPrice') ?? '');
        setMaxPrice(searchParams.get('maxPrice') ?? '');
        setSort(searchParams.get('sort') ?? 'popular');
        setPage(Math.max(1, Number(searchParams.get('page') || '1') || 1));
    }, [searchParams]);

    // Sync active filters & page back to URL so links are shareable and reload-safe
    useEffect(() => {
        const urlParams = new URLSearchParams();
        if (q.trim()) urlParams.set('q', q.trim());
        if (category) urlParams.set('category', category);
        if (condition) urlParams.set('condition', condition);
        if (regionFilter) urlParams.set('regionId', regionFilter);
        if (verifiedOnly) urlParams.set('verified', 'true');
        if (freeShippingOnly) urlParams.set('freeShipping', 'true');
        if (pickupOnly) urlParams.set('pickup', 'true');
        if (dealsOnly) urlParams.set('deals', 'true');
        if (minPrice.trim()) urlParams.set('minPrice', minPrice.trim());
        if (maxPrice.trim()) urlParams.set('maxPrice', maxPrice.trim());
        if (sort && sort !== 'popular') urlParams.set('sort', sort);
        if (page > 1) urlParams.set('page', String(page));

        const nextQuery = urlParams.toString();
        if (nextQuery !== lastSyncedQueryRef.current) {
            lastSyncedQueryRef.current = nextQuery;
            router.replace(nextQuery ? `/explorar?${nextQuery}` : '/explorar', { scroll: false });
        }
    }, [category, condition, dealsOnly, freeShippingOnly, maxPrice, minPrice, page, pickupOnly, q, regionFilter, router, sort, verifiedOnly]);

    const [categories, setCategories] = useState<TiendaCategoryView[]>([]);
    const [products, setProducts] = useState<TiendaProductCardView[]>([]);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void tiendasFetch<{ categories: TiendaCategoryView[] }>('/api/public/tiendas/categories').then((res) => {
            if (res.ok && res.data) setCategories(res.data.categories);
        });
    }, []);

    const loadProducts = useCallback(async () => {
        setLoading(true);
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (category) params.set('category', category);
        if (condition) params.set('condition', condition);
        if (regionFilter) params.set('regionId', regionFilter);
        if (verifiedOnly) params.set('verified', 'true');
        if (freeShippingOnly) params.set('freeShipping', 'true');
        if (pickupOnly) params.set('pickup', 'true');
        if (dealsOnly) params.set('deals', 'true');
        if (minPrice.trim()) params.set('minPrice', minPrice.trim());
        if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
        if (sort) params.set('sort', sort);
        params.set('page', String(page));
        params.set('pageSize', '24');

        const res = await tiendasFetch<TiendasProductsSearchResponse>(`/api/public/tiendas/products?${params.toString()}`);
        if (res.ok && res.data) {
            setProducts(res.data.items);
            setTotal(res.data.total);
            setTotalPages(Math.max(1, res.data.totalPages || 1));
        }
        setLoading(false);
    }, [category, condition, dealsOnly, freeShippingOnly, maxPrice, minPrice, page, pickupOnly, q, regionFilter, sort, verifiedOnly]);

    useEffect(() => {
        void loadProducts();
    }, [loadProducts]);

    const clearAllFilters = () => {
        setQ('');
        setCategory('');
        setCondition('');
        setRegionFilter('');
        setVerifiedOnly(false);
        setFreeShippingOnly(false);
        setPickupOnly(false);
        setDealsOnly(false);
        setMinPrice('');
        setMaxPrice('');
        setPage(1);
        lastSyncedQueryRef.current = '';
        router.replace('/explorar');
    };

    const activeCategoryObj = categories.find((c) => c.slug === category);
    const activeRegionObj = LOCATION_REGIONS.find((r) => r.id === regionFilter);
    const hasAnyFilter = Boolean(
        q.trim()
        || category
        || condition
        || regionFilter
        || verifiedOnly
        || freeShippingOnly
        || pickupOnly
        || dealsOnly
        || minPrice
        || maxPrice,
    );

    const sidebarContent = (
        <div className="space-y-5">
            <div className="space-y-2">
                <ToggleSwitch
                    checked={freeShippingOnly}
                    onChange={() => {
                        setFreeShippingOnly((v) => !v);
                        setPage(1);
                    }}
                    label="Despacho gratis"
                    sublabel="Envío sin recargo"
                    icon={<IconTruck size={14} className="text-success" />}
                />
                <ToggleSwitch
                    checked={dealsOnly}
                    onChange={() => {
                        setDealsOnly((v) => !v);
                        setPage(1);
                    }}
                    label="Oportunidades directas"
                    sublabel="Con rebaja publicada"
                    icon={<IconBolt size={14} className="text-(--accent-ink)" />}
                />
                <ToggleSwitch
                    checked={verifiedOnly}
                    onChange={() => {
                        setVerifiedOnly((v) => !v);
                        setPage(1);
                    }}
                    label="Vitrinas Verificadas"
                    sublabel="RUT auditado en Chile"
                    icon={<IconShieldCheck size={14} className="text-(--accent-ink)" />}
                />
                <ToggleSwitch
                    checked={pickupOnly}
                    onChange={() => {
                        setPickupOnly((v) => !v);
                        setPage(1);
                    }}
                    label="Retiro presencial"
                    sublabel="Sin costo en tienda"
                    icon={<IconMapPin size={14} className="text-(--accent-ink)" />}
                />
            </div>

            {/* Filtro real por Región de la vitrina */}
            <div className="border-t border-(--border) pt-4">
                <p className="mb-2 text-xs font-bold tracking-wide text-(--fg) uppercase">Región de la vitrina</p>
                <select aria-label="Región de la vitrina"
                    value={regionFilter}
                    onChange={(e) => {
                        setRegionFilter(e.target.value);
                        setPage(1);
                    }}
                    className="form-select h-9 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-medium text-(--fg)"
                >
                    <option value="">Todo Chile</option>
                    {LOCATION_REGIONS.map((reg) => (
                        <option key={reg.id} value={reg.id}>
                            {reg.name}
                        </option>
                    ))}
                </select>
                {deliveryLocation.regionId && regionFilter !== deliveryLocation.regionId ? (
                    <button
                        type="button"
                        onClick={() => {
                            setRegionFilter(deliveryLocation.regionId);
                            setPage(1);
                        }}
                        className="mt-1.5 text-2xs font-bold text-(--accent-ink) hover:underline"
                    >
                        Filtrar en mi región ({deliveryLocation.communeName})
                    </button>
                ) : null}
            </div>

            {/* Categorías */}
            <div className="border-t border-(--border) pt-4">
                <p className="mb-2.5 text-xs font-bold tracking-wide text-(--fg) uppercase">Categorías</p>
                <ul className="space-y-1 text-xs">
                    <li>
                        <button
                            type="button"
                            onClick={() => {
                                setCategory('');
                                setPage(1);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors ${
                                !category ? 'bg-(--accent-subtle) font-bold text-(--accent-ink)' : 'text-(--fg-muted) hover:text-(--fg)'
                            }`}
                        >
                            <span>Todas las categorías</span>
                        </button>
                    </li>
                    {categories.map((cat) => {
                        const active = category === cat.slug;
                        return (
                            <li key={cat.id}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCategory(cat.slug);
                                        setPage(1);
                                    }}
                                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition-colors ${
                                        active
                                            ? 'bg-(--accent-subtle) font-bold text-(--accent-ink)'
                                            : 'text-(--fg-muted) hover:bg-(--bg-subtle) hover:text-(--fg)'
                                    }`}
                                >
                                    <span className="truncate">{cat.name}</span>
                                    {typeof cat.productCount === 'number' ? (
                                        <span className="text-2xs opacity-75">({cat.productCount})</span>
                                    ) : null}
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>

            {/* Precio */}
            <div className="border-t border-(--border) pt-4">
                <p className="mb-2.5 text-xs font-bold tracking-wide text-(--fg) uppercase">Precio</p>
                <div className="mb-3 space-y-1 text-xs text-(--fg-muted)">
                    <button
                        type="button"
                        onClick={() => {
                            setMinPrice('');
                            setMaxPrice('25000');
                        }}
                        className="block hover:text-(--accent-ink)"
                    >
                        Hasta $25.000
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setMinPrice('25000');
                            setMaxPrice('55000');
                        }}
                        className="block hover:text-(--accent-ink)"
                    >
                        $25.000 a $55.000
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setMinPrice('55000');
                            setMaxPrice('');
                        }}
                        className="block hover:text-(--accent-ink)"
                    >
                        Más de $55.000
                    </button>
                </div>
                <div className="flex items-center gap-1.5">
                    <input
                        type="number"
                        min={0}
                        placeholder="Mínimo"
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        className="h-8 w-full rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs outline-none focus:border-(--accent)"
                    />
                    <span className="text-xs text-(--fg-muted)">–</span>
                    <input
                        type="number"
                        min={0}
                        placeholder="Máximo"
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        className="h-8 w-full rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs outline-none focus:border-(--accent)"
                    />
                </div>
            </div>

            {/* Condición */}
            <div className="border-t border-(--border) pt-4">
                <p className="mb-2.5 text-xs font-bold tracking-wide text-(--fg) uppercase">Condición</p>
                <div className="space-y-1 text-xs">
                    {[
                        { value: '', label: 'Todas' },
                        { value: 'new', label: 'Nuevo' },
                        { value: 'refurbished', label: 'Reacondicionado' },
                        { value: 'used', label: 'Usado' },
                    ].map((opt) => (
                        <button
                            key={opt.value}
                            type="button"
                            onClick={() => setCondition(opt.value)}
                            className={`block w-full rounded-lg px-2 py-1.5 text-left ${
                                condition === opt.value
                                    ? 'bg-(--accent-subtle) font-bold text-(--accent-ink)'
                                    : 'text-(--fg-muted) hover:text-(--fg)'
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );

    return (
        <main className="flex-1 bg-(--bg-canvas) py-6">
            <div className="container-app">
                {/* Breadcrumb y barra superior */}
                <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <div className="flex items-center gap-1.5 text-xs text-(--fg-muted)">
                            <Link href="/" className="hover:text-(--accent-ink)">Inicio</Link>
                            <span>/</span>
                            <span className="font-medium text-(--fg)">
                                {activeCategoryObj ? activeCategoryObj.name : 'Catálogo'}
                            </span>
                        </div>
                        <h1 className="type-public-title mt-1 text-(--fg)">
                            {q.trim()
                                ? `Resultados para "${q.trim()}"`
                                : dealsOnly
                                    ? 'Ofertas del día'
                                    : activeCategoryObj
                                        ? activeCategoryObj.name
                                        : 'Explorar productos'}
                        </h1>
                        <p className="text-xs text-(--fg-muted)">
                            {loading ? 'Cargando resultados…' : `${total} resultados a precio directo (0% comisión)`}
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setMobileFiltersOpen((v) => !v)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-(--border) bg-(--surface) px-3 text-xs font-bold text-(--fg) lg:hidden"
                        >
                            <IconAdjustmentsHorizontal size={15} /> Filtros
                        </button>

                        <div className="flex items-center gap-2">
                            <span className="hidden whitespace-nowrap text-xs text-(--fg-muted) sm:inline">Ordenar por:</span>
                            <select aria-label="Ordenar por"
                                value={sort}
                                onChange={(e) => setSort(e.target.value)}
                                className="form-select h-9 rounded-xl border border-(--border) bg-(--surface) px-3 text-xs font-semibold text-(--fg) outline-none focus:border-(--accent)"
                            >
                                <option value="popular">Más vendidos</option>
                                <option value="discount">Mayor descuento</option>
                                <option value="price_asc">Menor precio</option>
                                <option value="price_desc">Mayor precio</option>
                                <option value="newest">Más recientes</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Chips de filtros activos */}
                {hasAnyFilter ? (
                    <div className="mb-4 flex flex-wrap items-center gap-1.5">
                        {q.trim() ? (
                            <button
                                type="button"
                                onClick={() => setQ('')}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                &ldquo;{q.trim()}&rdquo; <IconX size={12} />
                            </button>
                        ) : null}
                        {activeCategoryObj ? (
                            <button
                                type="button"
                                onClick={() => setCategory('')}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                {activeCategoryObj.name} <IconX size={12} />
                            </button>
                        ) : null}
                        {dealsOnly ? (
                            <button
                                type="button"
                                onClick={() => setDealsOnly(false)}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                En oferta <IconX size={12} />
                            </button>
                        ) : null}
                        {freeShippingOnly ? (
                            <button
                                type="button"
                                onClick={() => setFreeShippingOnly(false)}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                Envío gratis <IconX size={12} />
                            </button>
                        ) : null}
                        {verifiedOnly ? (
                            <button
                                type="button"
                                onClick={() => setVerifiedOnly(false)}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                Tiendas Oficiales <IconX size={12} />
                            </button>
                        ) : null}
                        {maxPrice ? (
                            <button
                                type="button"
                                onClick={() => setMaxPrice('')}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                Hasta {formatClp(Number(maxPrice))} <IconX size={12} />
                            </button>
                        ) : null}
                        {activeRegionObj ? (
                            <button
                                type="button"
                                onClick={() => setRegionFilter('')}
                                className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--surface) px-3 py-1 text-xs font-semibold text-(--fg)"
                            >
                                {activeRegionObj.name} <IconX size={12} />
                            </button>
                        ) : null}
                        <button
                            type="button"
                            onClick={clearAllFilters}
                            className="ml-1 text-xs font-bold text-(--accent-ink) hover:underline"
                        >
                            Limpiar filtros
                        </button>
                    </div>
                ) : null}

                {/* Filtros móviles desplegables */}
                {mobileFiltersOpen ? (
                    <div className="mb-4 rounded-2xl border border-(--border) bg-(--surface) p-4 lg:hidden">
                        {sidebarContent}
                    </div>
                ) : null}

                {/* Layout Retail: Sidebar Izquierda (3 cols) + Grilla 4 Columnas (9 cols) */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <aside className="hidden lg:col-span-3 lg:block">
                        <div className="sticky top-24 rounded-2xl border border-(--border) bg-(--surface) p-4">
                            {sidebarContent}
                        </div>
                    </aside>

                    <section className="lg:col-span-9">
                        {loading ? (
                            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4">
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                                    <div key={n} className="aspect-[3/4] animate-pulse rounded-2xl bg-(--surface)" />
                                ))}
                            </div>
                        ) : products.length ? (
                            <div className="space-y-6">
                                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4">
                                    {products.map((product) => (
                                        <ProductCard key={product.id} product={product} variant={dealsOnly ? 'deal' : 'default'} />
                                    ))}
                                </div>

                                {totalPages > 1 ? (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--border) bg-(--surface) px-4 py-3">
                                        <p className="text-xs text-(--fg-muted)">
                                            Página <strong className="text-(--fg)">{page}</strong> de <strong className="text-(--fg)">{totalPages}</strong> ({total} productos)
                                        </p>
                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                disabled={page <= 1}
                                                onClick={() => {
                                                    setPage((p) => Math.max(1, p - 1));
                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                }}
                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold text-(--fg) disabled:opacity-40"
                                            >
                                                <IconChevronLeft size={14} /> Anterior
                                            </button>
                                            {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => i + 1).map((pageNum) => (
                                                <button
                                                    key={pageNum}
                                                    type="button"
                                                    onClick={() => {
                                                        setPage(pageNum);
                                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                                    }}
                                                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold transition-colors ${
                                                        page === pageNum
                                                            ? 'bg-(--button-primary-bg) text-(--accent-contrast)'
                                                            : 'border border-(--border) bg-(--bg) text-(--fg) hover:border-(--accent)'
                                                    }`}
                                                >
                                                    {pageNum}
                                                </button>
                                            ))}
                                            <button
                                                type="button"
                                                disabled={page >= totalPages}
                                                onClick={() => {
                                                    setPage((p) => Math.min(totalPages, p + 1));
                                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                                }}
                                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-(--border) bg-(--bg) px-2.5 text-xs font-semibold text-(--fg) disabled:opacity-40"
                                            >
                                                Siguiente <IconChevronRight size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : (
                            <div className="rounded-2xl border border-(--border) bg-(--surface) p-12 text-center">
                                <IconShoppingBag size={40} className="mx-auto mb-3 text-(--fg-muted)" />
                                <h2 className="text-base font-bold text-(--fg)">No encontramos publicaciones con esos filtros</h2>
                                <p className="mt-1 text-xs text-(--fg-muted)">
                                    Prueba quitando algún filtro o explorando todas las categorías disponibles.
                                </p>
                                <button
                                    type="button"
                                    onClick={clearAllFilters}
                                    className="mt-4 inline-flex h-10 items-center rounded-xl bg-(--button-primary-bg) px-5 text-xs font-bold text-(--accent-contrast)"
                                >
                                    Ver todo el catálogo
                                </button>
                            </div>
                        )}
                    </section>
                </div>
            </div>
        </main>
    );
}

export default function ExplorarPage() {
    return (
        <>
            <Header />
            <Suspense fallback={<div className="container-app flex-1 py-12 text-sm text-(--fg-muted)">Cargando catálogo…</div>}>
                <ExplorarContent />
            </Suspense>
            <Footer />
        </>
    );
}

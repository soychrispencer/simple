'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { IconAdjustmentsHorizontal, IconArrowsSort, IconX } from '@tabler/icons-react';
import type { TiendaCategoryView, TiendaProductCardView } from '@simple/types';
import { LOCATION_REGIONS } from '@simple/utils';
import { DeliveryPicker } from '@/components/public/delivery-picker';
import { ProductGrid } from '@/components/public/product-card';
import { ProductSearch } from '@/components/public/product-search';
import { conditionLabel, formatClp } from '@/lib/format';
import { tiendasFetch, type TiendasProductsSearchResponse } from '@/lib/tiendas-api';

const SORT_OPTIONS = [
    { value: 'popular', label: 'Más vendidos' },
    { value: 'newest', label: 'Recientes' },
    { value: 'discount', label: 'Mayor rebaja' },
    { value: 'price_asc', label: 'Menor precio' },
    { value: 'price_desc', label: 'Mayor precio' },
];

export type InitialSearch = {
    /** `null` si el servidor no los pudo cargar: se piden desde el navegador. */
    results: TiendasProductsSearchResponse | null;
    categories: TiendaCategoryView[] | null;
};

export function ProductExplorer({ initial }: { initial: InitialSearch }) {
    const searchParams = useSearchParams();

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
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [failed, setFailed] = useState(false);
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
            // Solo cambia la dirección: los productos los pide esta misma página.
            window.history.replaceState(null, '', nextQuery ? `/explorar?${nextQuery}` : '/explorar');
        }
    }, [category, condition, dealsOnly, freeShippingOnly, maxPrice, minPrice, page, pickupOnly, q, regionFilter, sort, verifiedOnly]);

    const [categories, setCategories] = useState<TiendaCategoryView[]>(initial.categories ?? []);
    const [products, setProducts] = useState<TiendaProductCardView[]>(initial.results?.items ?? []);
    const [total, setTotal] = useState(initial.results?.total ?? 0);
    const [totalPages, setTotalPages] = useState(Math.max(1, initial.results?.totalPages || 1));
    const [loading, setLoading] = useState(!initial.results);
    const ready = useRef(Boolean(initial.results));

    useEffect(() => {
        if (initial.categories) return;
        void tiendasFetch<{ categories: TiendaCategoryView[] }>('/api/public/tiendas/categories').then((res) => {
            if (res.ok && res.data) setCategories(res.data.categories);
        });
    }, [initial.categories]);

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
        setFailed(!res.data);
        setLoading(false);
    }, [category, condition, dealsOnly, freeShippingOnly, maxPrice, minPrice, page, pickupOnly, q, regionFilter, sort, verifiedOnly]);

    useEffect(() => {
        if (ready.current) {
            ready.current = false;
            return;
        }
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
        window.history.replaceState(null, '', '/explorar');
    };

    /** Cambiar un filtro vuelve a la primera página. */
    const change = <Value,>(set: (value: Value) => void) => (value: Value) => { set(value); setPage(1); };
    const goToPage = (next: number) => {
        setPage(next);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const activeCategory = categories.find((item) => item.slug === category);
    const activeRegion = LOCATION_REGIONS.find((item) => item.id === regionFilter);
    const priceLabel = minPrice && maxPrice
        ? `${formatClp(Number(minPrice))} a ${formatClp(Number(maxPrice))}`
        : minPrice ? `Desde ${formatClp(Number(minPrice))}` : maxPrice ? `Hasta ${formatClp(Number(maxPrice))}` : '';
    const active = [
        q.trim() ? { label: `«${q.trim()}»`, clear: () => change(setQ)('') } : null,
        activeCategory ? { label: activeCategory.name, clear: () => change(setCategory)('') } : null,
        dealsOnly ? { label: 'En oferta', clear: () => change(setDealsOnly)(false) } : null,
        freeShippingOnly ? { label: 'Envío gratis', clear: () => change(setFreeShippingOnly)(false) } : null,
        pickupOnly ? { label: 'Con retiro', clear: () => change(setPickupOnly)(false) } : null,
        verifiedOnly ? { label: 'Tienda verificada', clear: () => change(setVerifiedOnly)(false) } : null,
        condition ? { label: conditionLabel(condition), clear: () => change(setCondition)('') } : null,
        priceLabel ? { label: priceLabel, clear: () => { setMinPrice(''); setMaxPrice(''); setPage(1); } } : null,
        activeRegion ? { label: activeRegion.name, clear: () => change(setRegionFilter)('') } : null,
    ].filter((item): item is { label: string; clear: () => void } => item !== null);

    const switches = [
        { label: 'En oferta', on: dealsOnly, set: setDealsOnly },
        { label: 'Envío gratis', on: freeShippingOnly, set: setFreeShippingOnly },
        { label: 'Retiro en tienda', on: pickupOnly, set: setPickupOnly },
        { label: 'Tienda verificada', on: verifiedOnly, set: setVerifiedOnly },
    ];
    const title = activeCategory?.name ?? (dealsOnly ? 'Ofertas' : 'Productos');
    const status = failed ? 'No disponible por ahora' : loading ? 'Buscando…' : `${total.toLocaleString('es-CL')} ${total === 1 ? 'producto' : 'productos'}`;

    return (
        <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8">
            <header>
                <h1 className="type-page-title">{title}</h1>
                <p className="mt-2 text-(--fg-muted)" role="status">{status}</p>
            </header>

            <ProductSearch initialQuery={q} onSearch={change(setQ)} />

            <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)">
                <button type="button" className="simple-chip lg:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
                    <IconAdjustmentsHorizontal size={18} aria-hidden /> Filtros
                    {active.length > 0 ? <span className="simple-chip__count">{active.length}</span> : null}
                </button>
                <label className="simple-chip relative">
                    <IconArrowsSort size={18} className="shrink-0" aria-hidden />
                    <select value={sort} onChange={(event) => change(setSort)(event.target.value)} className="cursor-pointer appearance-none bg-transparent outline-none" aria-label="Ordenar">
                        {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                </label>
                {active.map(({ label, clear }) => (
                    <button key={label} type="button" className="simple-chip simple-chip--ink" onClick={clear} aria-label={`Quitar ${label}`}>
                        {label} <IconX size={16} aria-hidden />
                    </button>
                ))}
                {active.length > 1 ? <button type="button" className="simple-link px-3" onClick={clearAllFilters}>Quitar todo</button> : null}
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6">
                <aside className={`simple-card gap-6 p-5 lg:sticky lg:top-24 lg:grid lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto ${filtersOpen ? 'grid' : 'hidden'}`} aria-label="Filtros">
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Mostrar solo">
                        {switches.map(({ label, on, set }) => (
                            <button key={label} type="button" className="simple-chip simple-chip--soft" aria-pressed={on} onClick={() => change(set)(!on)}>{label}</button>
                        ))}
                    </div>
                    <label className="grid gap-1.5 text-sm text-(--fg-muted)">
                        Categoría
                        <select className="form-select w-full" value={category} onChange={(event) => change(setCategory)(event.target.value)}>
                            <option value="">Todas</option>
                            {categories.map((item) => <option key={item.id} value={item.slug}>{item.name}{item.productCount ? ` (${item.productCount})` : ''}</option>)}
                        </select>
                    </label>
                    <label className="grid gap-1.5 text-sm text-(--fg-muted)">
                        Estado
                        <select className="form-select w-full" value={condition} onChange={(event) => change(setCondition)(event.target.value)}>
                            <option value="">Todos</option>
                            <option value="new">Nuevo</option>
                            <option value="refurbished">Reacondicionado</option>
                            <option value="used">Usado</option>
                        </select>
                    </label>
                    <fieldset className="grid grid-cols-2 gap-2">
                        <legend className="mb-1.5 text-sm text-(--fg-muted)">Precio</legend>
                        <input type="number" min={0} inputMode="numeric" placeholder="Desde" aria-label="Precio desde" className="form-input w-full min-w-0" value={minPrice} onChange={(event) => change(setMinPrice)(event.target.value)} />
                        <input type="number" min={0} inputMode="numeric" placeholder="Hasta" aria-label="Precio hasta" className="form-input w-full min-w-0" value={maxPrice} onChange={(event) => change(setMaxPrice)(event.target.value)} />
                    </fieldset>
                    <label className="grid gap-1.5 text-sm text-(--fg-muted)">
                        Tiendas de
                        <select className="form-select w-full" value={regionFilter} onChange={(event) => change(setRegionFilter)(event.target.value)}>
                            <option value="">Todo Chile</option>
                            {LOCATION_REGIONS.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
                        </select>
                    </label>
                    <button type="button" className="simple-chip simple-chip--ink lg:hidden" onClick={() => setFiltersOpen(false)}>Ver productos</button>
                </aside>

                <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
                    <DeliveryPicker />
                    {failed ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">No pudimos cargar los productos</p>
                            <p className="text-(--fg-muted)">Revisa tu conexión e inténtalo de nuevo.</p>
                            <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={() => void loadProducts()}>Reintentar</button>
                        </div>
                    ) : !loading && products.length === 0 ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">Nada con esos filtros</p>
                            <p className="text-(--fg-muted)">Prueba con otra palabra o quita algún filtro.</p>
                            {active.length > 0 ? <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={clearAllFilters}>Ver todos</button> : null}
                        </div>
                    ) : (
                        <ProductGrid products={products} loading={loading} />
                    )}
                    {totalPages > 1 ? (
                        <nav className="flex items-center justify-between gap-3 pt-2" aria-label="Páginas">
                            <button type="button" className="simple-chip" disabled={page <= 1} onClick={() => goToPage(page - 1)}>Anterior</button>
                            <span className="text-(--fg-muted)">{page} de {totalPages}</span>
                            <button type="button" className="simple-chip" disabled={page >= totalPages} onClick={() => goToPage(page + 1)}>Siguiente</button>
                        </nav>
                    ) : null}
                </section>
            </div>
        </div>
    );
}

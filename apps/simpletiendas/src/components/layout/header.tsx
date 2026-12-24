'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    IconBuildingStore,
    IconCategory,
    IconChevronDown,
    IconHeart,
    IconHeartFilled,
    IconMapPin,
    IconPackage,
    IconPlus,
    IconSearch,
    IconShieldCheck,
    IconShoppingBag,
    IconSparkles,
    IconTag,
    IconTruck,
} from '@tabler/icons-react';
import type { TiendaCategoryView } from '@simple/types';
import { getCommunesForRegion, LOCATION_REGIONS } from '@simple/utils';
import { MarketplaceHeader, type PanelNotification } from '@simple/marketplace-header';
import { getTiendasPanelNavItems, isTiendasPanelNavActive } from '@/components/panel/panel-nav-config';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { useCart } from '@/context/cart-context';
import { formatClp } from '@/lib/format';
import {
    tiendasFetch,
    type TiendasNotificationsResponse,
    type TiendasSuggestResponse,
} from '@/lib/tiendas-api';

const QUICK_DISCOVERY_TERMS = [
    'Cafetera acero',
    'Audífonos ANC',
    'Teclado español',
    'Freidora 6.5L',
    'Zapatillas trail',
    'Vitamina C',
];

export function Header({ variant = 'site' }: { variant?: 'site' | 'panel' } = {}) {
    const router = useRouter();
    const pathname = usePathname();
    const getItems = useCallback(() => getTiendasPanelNavItems(), []);
    const {
        totalCount,
        totalSubtotalClp,
        openDrawer,
        deliveryLocation,
        setDeliveryLocation,
        favoritesCount,
    } = useCart();

    const [searchText, setSearchText] = useState('');
    const [searchFocused, setSearchFocused] = useState(false);
    const [suggestData, setSuggestData] = useState<TiendasSuggestResponse>({
        stores: [],
        categories: [],
        products: [],
    });
    const [searching, setSearching] = useState(false);
    const [categories, setCategories] = useState<TiendaCategoryView[]>([]);
    const [catMenuOpen, setCatMenuOpen] = useState(false);
    const [locMenuOpen, setLocMenuOpen] = useState(false);

    // Selector real de Región y Comuna de Chile (@simple/utils)
    const [draftRegionId, setDraftRegionId] = useState(deliveryLocation.regionId);
    const [draftCommuneId, setDraftCommuneId] = useState(deliveryLocation.communeId);

    useEffect(() => {
        setDraftRegionId(deliveryLocation.regionId);
        setDraftCommuneId(deliveryLocation.communeId);
    }, [deliveryLocation.communeId, deliveryLocation.regionId]);

    const availableCommunes = useMemo(
        () => (draftRegionId ? getCommunesForRegion(draftRegionId) : []),
        [draftRegionId],
    );

    useEffect(() => {
        if (availableCommunes.length && !availableCommunes.some((c) => c.id === draftCommuneId)) {
            setDraftCommuneId(availableCommunes[0]!.id);
        }
    }, [availableCommunes, draftCommuneId]);

    const searchBoxRef = useRef<HTMLDivElement>(null);
    const catMenuRef = useRef<HTMLDivElement>(null);
    const locMenuRef = useRef<HTMLDivElement>(null);

    // Sincronizar texto del buscador cuando el usuario navega con ?q=
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const urlQ = new URLSearchParams(window.location.search).get('q') ?? '';
        if (pathname === '/explorar') {
            setSearchText(urlQ);
        }
    }, [pathname]);

    useEffect(() => {
        if (variant === 'panel') return;
        void tiendasFetch<{ categories: TiendaCategoryView[] }>('/api/public/tiendas/categories').then((res) => {
            if (res.ok && res.data?.categories) setCategories(res.data.categories);
        });
    }, [variant]);

    const fetchNotifications = useCallback(async (): Promise<PanelNotification[]> => {
        const res = await tiendasFetch<TiendasNotificationsResponse>('/api/tiendas/notifications');
        if (res.ok && res.data?.notifications) {
            return res.data.notifications;
        }
        return [];
    }, []);

    useEffect(() => {
        if (!searchFocused) return;
        const clean = searchText.trim();
        if (clean.length < 2) {
            setSuggestData({ stores: [], categories: [], products: [] });
            return;
        }
        setSearching(true);
        const timer = window.setTimeout(async () => {
            const res = await tiendasFetch<TiendasSuggestResponse>(
                `/api/public/tiendas/suggest?q=${encodeURIComponent(clean)}`,
            );
            if (res.ok && res.data) {
                setSuggestData({
                    stores: res.data.stores ?? [],
                    categories: res.data.categories ?? [],
                    products: res.data.products ?? [],
                });
            }
            setSearching(false);
        }, 160);
        return () => window.clearTimeout(timer);
    }, [searchFocused, searchText]);

    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            const target = e.target as Node;
            if (searchBoxRef.current && !searchBoxRef.current.contains(target)) setSearchFocused(false);
            if (catMenuRef.current && !catMenuRef.current.contains(target)) setCatMenuOpen(false);
            if (locMenuRef.current && !locMenuRef.current.contains(target)) setLocMenuOpen(false);
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const submitSearch = (termOverride?: string) => {
        const clean = (termOverride ?? searchText).trim();
        setSearchFocused(false);
        router.push(clean ? `/explorar?q=${encodeURIComponent(clean)}` : '/explorar');
    };

    const handleApplyLocation = () => {
        const reg = LOCATION_REGIONS.find((r) => r.id === draftRegionId) ?? LOCATION_REGIONS[0]!;
        const com = availableCommunes.find((c) => c.id === draftCommuneId) ?? availableCommunes[0];
        setDeliveryLocation({
            regionId: reg.id,
            regionName: reg.name,
            communeId: com?.id ?? reg.id,
            communeName: com?.name ?? reg.name,
        });
        setLocMenuOpen(false);
    };

    const hasSuggestions =
        suggestData.stores.length > 0
        || suggestData.categories.length > 0
        || suggestData.products.length > 0;

    const renderSearchBar = (className: string) => (
        <div ref={searchBoxRef} className={`relative ${className}`}>
            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    submitSearch();
                }}
                className="flex h-10 w-full items-center overflow-hidden rounded-2xl border border-(--border) bg-(--bg-subtle) pl-3.5 pr-1 transition-all focus-within:border-(--accent) focus-within:bg-(--surface) focus-within:ring-3 focus-within:ring-(--accent)/12"
            >
                <IconSearch size={17} className="shrink-0 text-(--fg-muted)" />
                <input
                    type="search"
                    value={searchText}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Busca productos o vitrinas directas en Chile…"
                    className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-(--fg) outline-none placeholder:text-(--fg-muted)"
                />
                <button
                    type="submit"
                    aria-label="Buscar"
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-(--accent) px-3.5 text-xs font-bold text-white transition-opacity hover:opacity-95"
                >
                    <span>Buscar</span>
                </button>
            </form>

            {searchFocused ? (
                <div className="absolute top-[calc(100%+8px)] right-0 left-0 z-[70] overflow-hidden rounded-2xl border border-(--border) bg-(--surface) shadow-2xl">
                    {searchText.trim().length >= 2 ? (
                        <div className="max-h-[75dvh] overflow-y-auto p-2.5">
                            {searching ? (
                                <p className="px-3 py-4 text-xs text-(--fg-muted)">Consultando vitrinas y catálogo…</p>
                            ) : hasSuggestions ? (
                                <div className="space-y-3">
                                    {/* Vitrinas Verificadas coincidentes */}
                                    {suggestData.stores.length > 0 ? (
                                        <div>
                                            <p className="px-2.5 pb-1 text-[10px] font-extrabold tracking-wider text-(--fg-muted) uppercase">
                                                Vitrinas encontradas
                                            </p>
                                            <div className="space-y-1">
                                                {suggestData.stores.map((store) => (
                                                    <Link
                                                        key={store.id}
                                                        href={`/tienda/${store.slug}`}
                                                        onClick={() => setSearchFocused(false)}
                                                        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition-colors hover:bg-(--bg-subtle)"
                                                    >
                                                        <div className="flex min-w-0 items-center gap-2.5">
                                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-(--accent-subtle) text-xs font-extrabold text-(--accent-ink)">
                                                                {store.logoUrl ? (
                                                                    <img src={store.logoUrl} alt="" className="h-full w-full object-cover" />
                                                                ) : (
                                                                    store.displayName.slice(0, 2).toUpperCase()
                                                                )}
                                                            </span>
                                                            <div className="min-w-0">
                                                                <p className="inline-flex items-center gap-1 truncate text-xs font-bold text-(--fg)">
                                                                    <span>{store.displayName}</span>
                                                                    {store.isVerified ? (
                                                                        <IconShieldCheck size={13} className="shrink-0 text-(--accent-ink)" />
                                                                    ) : null}
                                                                </p>
                                                                <p className="truncate text-[11px] text-(--fg-muted)">
                                                                    {store.communeName || 'Chile'} · Vitrina directa
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <span className="shrink-0 text-[11px] font-bold text-(--accent-ink)">
                                                            Ir a vitrina →
                                                        </span>
                                                    </Link>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    {/* Categorías coincidentes */}
                                    {suggestData.categories.length > 0 ? (
                                        <div className="flex flex-wrap gap-1.5 px-2">
                                            {suggestData.categories.map((cat) => (
                                                <Link
                                                    key={cat.id}
                                                    href={`/explorar?category=${encodeURIComponent(cat.slug)}`}
                                                    onClick={() => setSearchFocused(false)}
                                                    className="inline-flex items-center gap-1 rounded-full border border-(--accent-border) bg-(--accent-subtle) px-3 py-1 text-[11px] font-bold text-(--accent-ink)"
                                                >
                                                    <IconCategory size={12} /> {cat.name}
                                                </Link>
                                            ))}
                                        </div>
                                    ) : null}

                                    {/* Productos coincidentes */}
                                    {suggestData.products.length > 0 ? (
                                        <div>
                                            <p className="px-2.5 pb-1 text-[10px] font-extrabold tracking-wider text-(--fg-muted) uppercase">
                                                Productos directos
                                            </p>
                                            <div className="divide-y divide-(--border)/60">
                                                {suggestData.products.map((item) => (
                                                    <Link
                                                        key={item.id}
                                                        href={`/producto/${item.slug}`}
                                                        onClick={() => setSearchFocused(false)}
                                                        className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-(--bg-subtle)"
                                                    >
                                                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-(--border) bg-(--bg-subtle)">
                                                            {item.primaryImageUrl ? (
                                                                <img src={item.primaryImageUrl} alt="" className="h-full w-full object-cover" />
                                                            ) : null}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-xs font-semibold text-(--fg)">{item.title}</p>
                                                            <p className="truncate text-[11px] text-(--fg-muted)">
                                                                {item.store.displayName}
                                                                {item.store.communeName ? ` · ${item.store.communeName}` : ''}
                                                            </p>
                                                        </div>
                                                        <span className="shrink-0 text-sm font-extrabold text-(--fg)">
                                                            {formatClp(item.priceClp)}
                                                        </span>
                                                    </Link>
                                                ))}
                                            </div>
                                        </div>
                                    ) : null}

                                    <button
                                        type="button"
                                        onClick={() => submitSearch()}
                                        className="flex w-full items-center justify-center rounded-xl bg-(--bg-subtle) py-2 text-xs font-bold text-(--accent-ink) hover:bg-(--accent-subtle)"
                                    >
                                        Explorar todos los resultados para &ldquo;{searchText.trim()}&rdquo;
                                    </button>
                                </div>
                            ) : (
                                <p className="px-3 py-4 text-xs text-(--fg-muted)">
                                    Sin coincidencias exactas para &ldquo;{searchText.trim()}&rdquo;. Presiona Enter para buscar en todo el catálogo.
                                </p>
                            )}
                        </div>
                    ) : (
                        <div className="p-3.5">
                            <p className="mb-2 flex items-center gap-1 text-[11px] font-bold tracking-wider text-(--fg-muted) uppercase">
                                <IconSparkles size={13} className="text-(--accent-ink)" /> Búsquedas directas frecuentes
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_DISCOVERY_TERMS.map((term) => (
                                    <button
                                        key={term}
                                        type="button"
                                        onClick={() => {
                                            setSearchText(term);
                                            submitSearch(term);
                                        }}
                                        className="rounded-full border border-(--border) bg-(--bg-subtle) px-3 py-1 text-xs font-medium text-(--fg) transition-colors hover:border-(--accent) hover:text-(--accent-ink)"
                                    >
                                        {term}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            ) : null}
        </div>
    );

    const publicLinks = variant === 'panel'
        ? []
        : [
            { href: '/explorar', label: 'Catálogo directo' },
            { href: '/explorar?deals=true', label: 'Oportunidades' },
            { href: '/tiendas', label: 'Vitrinas verificadas' },
            { href: '/panel/compras', label: 'Mis compras' },
            { href: '/vender', label: 'Abrir mi vitrina (0%)' },
        ];

    return (
        <>
            <MarketplaceHeader
                brandAppId="simpletiendas"
                publicLinks={publicLinks}
                getPanelNavItems={getItems}
                isPanelNavActive={isTiendasPanelNavActive}
                fetchPanelNotifications={fetchNotifications}
                centerSlot={
                    variant === 'site' ? (
                        <div className="hidden md:block md:w-[min(560px,46vw)] lg:w-[min(640px,50vw)]">
                            {renderSearchBar('w-full')}
                        </div>
                    ) : undefined
                }
                primaryActionLabel="Publicar"
                primaryActionHref="/panel/publicar"
                primaryActionIcon={IconPlus}
                guestLoginLabel="Ingresar"
                guestRegisterLabel="Crear cuenta"
                desktopNavigationAt="lg"
            />

            {variant === 'site' ? (
                <div className="sticky top-0 z-30 border-b border-(--border) bg-(--surface)/95 backdrop-blur-md">
                    <div className="px-3 pt-2.5 pb-1.5 md:hidden">
                        {renderSearchBar('w-full')}
                    </div>

                    <div className="container-app flex min-h-10.5 items-center justify-between gap-3 py-1.5 text-xs">
                        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
                            {/* Selector real de Región y Comuna de Chile */}
                            <div ref={locMenuRef} className="relative shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setLocMenuOpen((v) => !v);
                                        setCatMenuOpen(false);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-transparent px-2.5 py-1 text-left transition-colors hover:border-(--border) hover:bg-(--bg-subtle)"
                                >
                                    <IconMapPin size={15} className="shrink-0 text-(--accent-ink)" />
                                    <span className="leading-tight">
                                        <span className="hidden text-[10px] text-(--fg-muted) sm:block">Destino despacho</span>
                                        <span className="font-bold text-(--fg)">{deliveryLocation.communeName}</span>
                                    </span>
                                    <IconChevronDown size={12} className="text-(--fg-muted)" />
                                </button>

                                {locMenuOpen ? (
                                    <div className="absolute top-[calc(100%+8px)] left-0 z-50 w-76 rounded-2xl border border-(--border) bg-(--surface) p-4 shadow-2xl">
                                        <p className="text-xs font-extrabold text-(--fg)">Calcula despacho real a tu comuna</p>
                                        <p className="mt-0.5 mb-3 text-[11px] text-(--fg-muted)">
                                            Ajusta automáticamente las tarifas regionales, locales y tu checkout.
                                        </p>

                                        <div className="space-y-2.5">
                                            <div>
                                                <label htmlFor="layout-header-region" className="mb-1 block text-[11px] font-semibold text-(--fg-muted)">Región</label>
                                                <select id="layout-header-region"
                                                    value={draftRegionId}
                                                    onChange={(e) => setDraftRegionId(e.target.value)}
                                                    className="form-select h-9 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-medium text-(--fg)"
                                                >
                                                    {LOCATION_REGIONS.map((reg) => (
                                                        <option key={reg.id} value={reg.id}>
                                                            {reg.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div>
                                                <label htmlFor="layout-header-comuna" className="mb-1 block text-[11px] font-semibold text-(--fg-muted)">Comuna</label>
                                                <select id="layout-header-comuna"
                                                    value={draftCommuneId}
                                                    onChange={(e) => setDraftCommuneId(e.target.value)}
                                                    className="form-select h-9 w-full rounded-xl border border-(--border) bg-(--bg) px-3 text-xs font-medium text-(--fg)"
                                                >
                                                    {availableCommunes.map((com) => (
                                                        <option key={com.id} value={com.id}>
                                                            {com.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <button
                                                type="button"
                                                onClick={handleApplyLocation}
                                                className="mt-1 flex h-9 w-full items-center justify-center rounded-xl bg-(--accent) text-xs font-bold text-white hover:opacity-95"
                                            >
                                                Confirmar comuna
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </div>

                            <span className="hidden h-4 w-px bg-(--border) sm:inline-block" />

                            {/* Rubros / Categorías con conteo real */}
                            <div ref={catMenuRef} className="relative shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setCatMenuOpen((v) => !v);
                                        setLocMenuOpen(false);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold text-(--fg) transition-colors hover:bg-(--bg-subtle)"
                                >
                                    <IconCategory size={15} className="text-(--accent-ink)" />
                                    <span>Rubros</span>
                                    <IconChevronDown size={13} className={`transition-transform ${catMenuOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {catMenuOpen ? (
                                    <div className="absolute top-[calc(100%+8px)] left-0 z-50 w-72 rounded-2xl border border-(--border) bg-(--surface) p-2 shadow-2xl sm:w-80">
                                        <div className="grid gap-0.5">
                                            <Link
                                                href="/explorar"
                                                onClick={() => setCatMenuOpen(false)}
                                                className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold text-(--accent-ink) hover:bg-(--accent-subtle)"
                                            >
                                                <span>Todo el catálogo directo</span>
                                                <span>→</span>
                                            </Link>
                                            {categories.map((cat) => (
                                                <Link
                                                    key={cat.id}
                                                    href={`/explorar?category=${encodeURIComponent(cat.slug)}`}
                                                    onClick={() => setCatMenuOpen(false)}
                                                    className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-(--fg) transition-colors hover:bg-(--bg-subtle) hover:text-(--accent-ink)"
                                                >
                                                    <span>{cat.name}</span>
                                                    {typeof cat.productCount === 'number' ? (
                                                        <span className="rounded-full bg-(--bg-subtle) px-2 py-0.5 text-[10px] font-semibold text-(--fg-muted)">
                                                            {cat.productCount}
                                                        </span>
                                                    ) : null}
                                                </Link>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                            </div>

                            {/* Navegación con identidad SimpleTiendas */}
                            <nav className="no-scrollbar flex items-center gap-1 overflow-x-auto">
                                <Link
                                    href="/explorar?deals=true"
                                    className="inline-flex shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium text-(--fg-muted) transition-colors hover:bg-(--bg-subtle) hover:text-(--accent-ink)"
                                >
                                    <IconTag size={14} className="text-(--accent-ink)" />
                                    <span>Oportunidades</span>
                                </Link>
                                <Link
                                    href="/tiendas"
                                    className={`hidden shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium transition-colors hover:bg-(--bg-subtle) hover:text-(--fg) sm:inline-flex ${
                                        pathname === '/tiendas' ? 'font-bold text-(--accent-ink)' : 'text-(--fg-muted)'
                                    }`}
                                >
                                    <IconShieldCheck size={14} className="text-(--accent-ink)" />
                                    <span>Vitrinas Verificadas</span>
                                </Link>
                                <Link
                                    href="/explorar?freeShipping=true"
                                    className="hidden shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium text-(--fg-muted) transition-colors hover:bg-(--bg-subtle) hover:text-(--fg) md:inline-flex"
                                >
                                    <IconTruck size={14} className="text-emerald-600 dark:text-emerald-400" />
                                    <span>Despacho gratis</span>
                                </Link>
                                <Link
                                    href="/vender"
                                    className={`hidden shrink-0 items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium transition-colors hover:bg-(--bg-subtle) hover:text-(--fg) xl:inline-flex ${
                                        pathname === '/vender' ? 'font-bold text-(--accent-ink)' : 'text-(--fg-muted)'
                                    }`}
                                >
                                    <IconBuildingStore size={14} />
                                    <span>0% comisión para tiendas</span>
                                </Link>
                            </nav>
                        </div>

                        {/* Acciones comprador: Guardados sincronizados con BD, Mis Compras, Mi Bolsa */}
                        <div className="flex shrink-0 items-center gap-1.5">
                            <Link
                                href="/panel/guardados"
                                className="hidden items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-medium text-(--fg-muted) transition-colors hover:bg-(--bg-subtle) hover:text-(--fg) lg:inline-flex"
                            >
                                {favoritesCount > 0 ? (
                                    <IconHeartFilled size={15} className="text-(--accent-ink)" />
                                ) : (
                                    <IconHeart size={15} />
                                )}
                                <span>Guardados</span>
                                {favoritesCount > 0 ? (
                                    <span className="rounded-full bg-(--accent-subtle) px-1.5 py-0.25 text-[10px] font-extrabold text-(--accent-ink)">
                                        {favoritesCount}
                                    </span>
                                ) : null}
                            </Link>
                            <Link
                                href="/panel/compras"
                                className="hidden items-center gap-1 rounded-xl px-2.5 py-1.5 font-medium text-(--fg-muted) transition-colors hover:bg-(--bg-subtle) hover:text-(--fg) md:inline-flex"
                            >
                                <IconPackage size={15} />
                                <span>Mis compras</span>
                            </Link>

                            <button
                                type="button"
                                onClick={openDrawer}
                                className="inline-flex items-center gap-2 rounded-2xl border border-(--accent-border) bg-(--accent-subtle) px-3.5 py-1.5 text-xs font-bold text-(--accent-ink) transition-all hover:bg-(--accent) hover:text-white"
                                aria-label="Abrir Mi Bolsa Simple"
                            >
                                <IconShoppingBag size={16} />
                                <span className="hidden sm:inline">
                                    {totalCount > 0 ? formatClp(totalSubtotalClp) : 'Mi Bolsa'}
                                </span>
                                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--accent) px-1.5 text-[11px] font-extrabold text-white">
                                    {totalCount}
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            <CartDrawer />
        </>
    );
}

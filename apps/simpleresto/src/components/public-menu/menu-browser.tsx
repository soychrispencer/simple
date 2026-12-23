'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconSearch, IconX } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { filterCount, MenuFilters, NO_FILTER, passesFilter, type MenuFilter } from '@/components/guest/menu-filters';
import { ProductFacts } from '@/components/guest/product-facts';
import { DIET_LABEL } from '@/lib/diet';
import { useLocalizedMenu, useT, type Translate } from '@/lib/i18n';
import { openingLabel } from '@/lib/opening-hours';
import type { PublicMenu, PublicMenuProduct, PublicModifierGroup } from '@/lib/public-menu';
import { SheetFrame } from './sheet-frame';

/**
 * Navegación del menú público: búsqueda, categorías fijas que siguen el scroll
 * y ficha del producto. Solo presenta lo que entrega la API (precios incluidos).
 */
type Section = PublicMenu['categories'][number] & { anchor: string };

export function money(amountMinor: number, currency: string): string {
    return formatMoney({ amountMinor, currency: currency as CurrencyCode });
}

export function groupRule(group: PublicModifierGroup, t: Translate): string {
    if (group.minSelect > 0 && group.minSelect === group.maxSelect) return group.minSelect === 1 ? t('Elige 1') : t('Elige {n}', { n: group.minSelect });
    if (group.minSelect > 0) return t('Elige de {n} a {m}', { n: group.minSelect, m: group.maxSelect });
    return group.maxSelect > 1 ? t('Opcional · hasta {n}', { n: group.maxSelect }) : t('Opcional');
}

function normalize(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function MenuBrowser({
    menu: original,
    quantities,
    renderSheet,
}: {
    menu: PublicMenu;
    /** Unidades ya agregadas al pedido, por producto (solo al pedir desde la mesa). */
    quantities?: Map<string, number>;
    /** Reemplaza la ficha de solo lectura; la usa el pedido desde la mesa. */
    renderSheet?: (product: PublicMenuProduct, close: () => void) => ReactNode;
}) {
    const t = useT();
    const menu = useLocalizedMenu(original);
    const sections: Section[] = useMemo(
        () => menu.categories.map((category, index) => ({ ...category, anchor: `seccion-${index + 1}` })),
        [menu.categories],
    );
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(sections[0]?.anchor ?? '');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [filter, setFilter] = useState<MenuFilter>(NO_FILTER);
    const [filtering, setFiltering] = useState(false);
    const products = useMemo(() => menu.categories.flatMap((category) => category.products), [menu.categories]);
    /** Por id: si cambia el idioma con la ficha abierta, se ve traducida. */
    const selected = products.find((product) => product.id === selectedId) ?? null;
    const canFilter = products.some((product) => product.diets.length > 0 || (product.allergens?.length ?? 0) > 0);
    const activeFilters = filterCount(filter);
    const unknown = filter.avoid.length > 0 ? products.filter((product) => product.allergens === null).length : 0;
    const navRef = useRef<HTMLDivElement>(null);

    const filtered = useMemo(() => {
        const term = normalize(query.trim());
        if (!term && activeFilters === 0) return sections;
        return sections
            .map((section) => ({
                ...section,
                products: section.products.filter((product) => passesFilter(product, filter) && normalize(`${product.name} ${product.description ?? ''}`).includes(term)),
            }))
            .filter((section) => section.products.length > 0);
    }, [activeFilters, filter, query, sections]);

    // Marca la categoría visible mientras se recorre el menú.
    useEffect(() => {
        if (query) return;
        const observer = new IntersectionObserver((entries) => {
            const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            if (visible[0]) setActive(visible[0].target.id);
        }, { rootMargin: '-120px 0px -60% 0px' });
        sections.forEach((section) => {
            const element = document.getElementById(section.anchor);
            if (element) observer.observe(element);
        });
        return () => observer.disconnect();
    }, [sections, query]);

    // Mantiene visible el chip activo en la barra horizontal.
    useEffect(() => {
        const chip = navRef.current?.querySelector<HTMLElement>(`[data-anchor="${active}"]`);
        chip?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }, [active]);

    const total = sections.reduce((sum, section) => sum + section.products.length, 0);

    return (
        <>
            <div className="rm-sticky-bar sticky top-0 z-20">
                <div className="mx-auto w-full max-w-5xl px-5 sm:px-8">
                    <div className="flex items-center gap-3 py-3">
                        <label className="rm-search group relative flex h-11 min-w-0 flex-1 items-center sm:max-w-xs">
                            <IconSearch size={18} stroke={1.8} className="pointer-events-none absolute left-3.5 text-fg-muted" aria-hidden />
                            <input
                                type="search"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={t('Buscar')}
                                className="h-full w-full rounded-full bg-transparent pl-10 pr-9 text-sm outline-none"
                                aria-label={t('Buscar en {n} productos', { n: total })}
                            />
                            {query ? (
                                <button type="button" onClick={() => setQuery('')} className="absolute right-2 inline-flex h-7 w-7 items-center justify-center rounded-full" aria-label={t('Limpiar búsqueda')}>
                                    <IconX size={16} stroke={2} />
                                </button>
                            ) : null}
                        </label>
                        {canFilter ? (
                            <button type="button" className="rm-filter" data-active={activeFilters > 0} onClick={() => setFiltering(true)}>
                                <IconAdjustmentsHorizontal size={18} stroke={1.8} aria-hidden /> {t('Filtros')}{activeFilters > 0 ? <span className="tabular-nums">{activeFilters}</span> : null}
                            </button>
                        ) : null}
                    </div>
                    {sections.length > 1 && !query && activeFilters === 0 ? (
                        <nav aria-label="Categorías" ref={navRef} className="-mx-5 overflow-x-auto px-5 pb-3 [scrollbar-width:none] sm:-mx-8 sm:px-8">
                            <ul className="flex gap-1.5">
                                {sections.map((section) => (
                                    <li key={section.anchor} className="shrink-0">
                                        <a
                                            href={`#${section.anchor}`}
                                            data-anchor={section.anchor}
                                            data-active={active === section.anchor}
                                            className="rm-chip inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium"
                                        >
                                            {section.name}
                                            <span className="rm-chip-count tabular-nums">{section.products.length}</span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ) : null}
                </div>
            </div>

            <div className="mx-auto w-full max-w-5xl px-5 pb-20 sm:px-8">
                {unknown > 0 ? <p role="status" className="rm-empty mt-6 rounded-2xl px-4 py-3 text-sm text-fg-secondary">{unknown === 1 ? t('1 producto sin información de alérgenos no aparece. Pregunta al personal.') : t('{n} productos sin información de alérgenos no aparecen. Pregunta al personal.', { n: unknown })}</p> : null}
                {filtered.length === 0 ? (
                    <div className="rm-empty mt-10 rounded-3xl px-6 py-14 text-center">
                        <p className="text-base font-semibold">{t(query || activeFilters > 0 ? 'Sin resultados' : 'El menú se está preparando')}</p>
                        <p className="mx-auto mt-1 max-w-xs text-sm text-fg-muted">
                            {t(query || activeFilters > 0 ? 'Prueba con otra búsqueda o quita los filtros.' : 'Este local todavía no publica sus productos. Vuelve pronto.')}
                        </p>
                    </div>
                ) : (
                    filtered.map((section) => (
                        <section key={section.anchor} id={section.anchor} className="scroll-mt-36 pt-10">
                            <div className="mb-4 flex items-baseline justify-between gap-4">
                                <h2 className="text-[1.375rem] font-semibold tracking-tight font-display">{section.name}</h2>
                                <span className="text-sm tabular-nums text-fg-muted">
                                    {section.products.length === 1 ? t('1 producto') : t('{n} productos', { n: section.products.length })}
                                </span>
                            </div>
                            <ul className="grid gap-3 md:grid-cols-2">
                                {section.products.map((product) => (
                                    <li key={product.id}>
                                        <ProductCard product={product} quantity={quantities?.get(product.id) ?? 0} onOpen={() => setSelectedId(product.id)} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))
                )}
            </div>

            {filtering ? <MenuFilters filter={filter} products={products} onChange={setFilter} onClose={() => setFiltering(false)} /> : null}
            {selected ? (
                renderSheet
                    ? renderSheet(selected, () => setSelectedId(null))
                    : <ProductSheet product={selected} hours={menu.location.hours} onClose={() => setSelectedId(null)} />
            ) : null}
        </>
    );
}

/** Precio vigente; si hay promoción por horario, también el de siempre. */
export function ProductPrice({ product }: { product: PublicMenuProduct }) {
    const t = useT();
    const { amountMinor, currency, regularMinor } = product.price;
    return <>{money(amountMinor, currency)}{regularMinor !== null ? <> <s className="rm-was"><span className="sr-only">{t('Antes')} </span>{money(regularMinor, currency)}</s></> : null}</>;
}

export function LeftTag({ product }: { product: PublicMenuProduct }) {
    const t = useT();
    if (!product.available || product.left === null) return null;
    return <span className="rm-tag">{product.left === 1 ? t('Queda 1') : t('Quedan {n}', { n: String(product.left) })}</span>;
}

function ProductCard({ product, quantity, onOpen }: { product: PublicMenuProduct; quantity: number; onOpen: () => void }) {
    const t = useT();
    const soldOut = !product.available;
    return (
        <button type="button" onClick={onOpen} className="rm-card group flex h-full w-full gap-4 rounded-3xl p-4 text-left" data-soldout={soldOut}>
            <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start gap-2">
                    <h3 className="text-[15px] font-semibold leading-snug">{product.name}</h3>
                    {quantity > 0 ? <span className="rm-count" aria-label={`${quantity} en tu pedido`}>{quantity}</span> : null}
                </div>
                {product.description ? (
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-fg-secondary">{product.description}</p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
                    <span className="text-[15px] font-semibold tabular-nums">
                        <ProductPrice product={product} />
                    </span>
                    {product.promo && !soldOut ? <span className="rm-tag">{product.promo}</span> : null}
                    <LeftTag product={product} />
                    {soldOut ? <span className="rm-tag rm-tag-muted">{t('Agotado hoy')}</span> : null}
                    {product.diets.map((diet) => <span key={diet} className="rm-tag rm-tag-muted">{t(DIET_LABEL[diet] ?? diet)}</span>)}
                    {!soldOut && product.modifierGroups.length > 0 ? <span className="rm-tag">{t('Personalizable')}</span> : null}
                </div>
            </div>
            {product.imageUrl ? (
                <div className="rm-thumb relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-2xl sm:h-28 sm:w-28">
                    {/* Fotos ya optimizadas a WebP por /api/media/upload. */}
                    <img src={product.imageUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                </div>
            ) : null}
        </button>
    );
}

function ProductSheet({ product, hours, onClose }: { product: PublicMenuProduct; hours: PublicMenu['location']['hours']; onClose: () => void }) {
    const t = useT();
    const soldOut = !product.available;
    return (
        <SheetFrame label={product.name} onClose={onClose}>
                <div className="overflow-y-auto">
                    {product.imageUrl ? (
                        <img src={product.imageUrl} alt="" className="aspect-[4/3] w-full object-cover" />
                    ) : <div className="h-14" />}
                    <div className="px-6 pb-8 pt-5">
                        <h2 className="pr-10 text-2xl font-semibold tracking-tight font-display">{product.name}</h2>
                        <div className="mt-2 flex items-center gap-2">
                            <span className="text-lg font-semibold tabular-nums"><ProductPrice product={product} /></span>
                            {product.promo && !soldOut ? <span className="rm-tag">{product.promo}</span> : null}
                            {soldOut ? <span className="rm-tag rm-tag-muted">{t('Agotado hoy')}</span> : null}
                        </div>
                        {product.description ? (
                            <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">{product.description}</p>
                        ) : null}
                        <ProductFacts product={product} />
                        {product.modifierGroups.map((group) => (
                            <div key={group.id} className="mt-6">
                                <div className="flex items-baseline justify-between gap-3">
                                    <h3 className="text-sm font-semibold">{group.name}</h3>
                                    <span className={group.minSelect > 0 ? 'rm-tag' : 'rm-tag rm-tag-muted'}>{groupRule(group, t)}</span>
                                </div>
                                <ul className="rm-options mt-2 overflow-hidden rounded-2xl">
                                    {group.options.map((option) => (
                                        <li key={option.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
                                            <span>{option.name}</span>
                                            <span className="tabular-nums text-fg-secondary">
                                                {option.priceDeltaMinor > 0 ? `+${money(option.priceDeltaMinor, product.price.currency)}` : t('Incluido')}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                        <p className="mt-8 text-center text-xs text-fg-muted">{hours?.open === false ? `${openingLabel(hours, t)}.` : t('Pide este producto directamente en el local.')}</p>
                    </div>
                </div>
        </SheetFrame>
    );
}

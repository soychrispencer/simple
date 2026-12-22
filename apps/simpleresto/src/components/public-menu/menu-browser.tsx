'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconSearch, IconX } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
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

export function groupRule(group: PublicModifierGroup): string {
    if (group.minSelect > 0 && group.minSelect === group.maxSelect) return group.minSelect === 1 ? 'Elige 1' : `Elige ${group.minSelect}`;
    if (group.minSelect > 0) return `Elige de ${group.minSelect} a ${group.maxSelect}`;
    return group.maxSelect > 1 ? `Opcional · hasta ${group.maxSelect}` : 'Opcional';
}

function normalize(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function MenuBrowser({
    menu,
    quantities,
    renderSheet,
}: {
    menu: PublicMenu;
    /** Unidades ya agregadas al pedido, por producto (solo al pedir desde la mesa). */
    quantities?: Map<string, number>;
    /** Reemplaza la ficha de solo lectura; la usa el pedido desde la mesa. */
    renderSheet?: (product: PublicMenuProduct, close: () => void) => ReactNode;
}) {
    const sections: Section[] = useMemo(
        () => menu.categories.map((category, index) => ({ ...category, anchor: `seccion-${index + 1}` })),
        [menu.categories],
    );
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(sections[0]?.anchor ?? '');
    const [selected, setSelected] = useState<PublicMenuProduct | null>(null);
    const navRef = useRef<HTMLDivElement>(null);

    const filtered = useMemo(() => {
        const term = normalize(query.trim());
        if (!term) return sections;
        return sections
            .map((section) => ({
                ...section,
                products: section.products.filter((product) => normalize(`${product.name} ${product.description ?? ''}`).includes(term)),
            }))
            .filter((section) => section.products.length > 0);
    }, [query, sections]);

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
                                placeholder={`Buscar en ${total} ${total === 1 ? 'producto' : 'productos'}`}
                                className="h-full w-full rounded-full bg-transparent pl-10 pr-9 text-sm outline-none"
                                aria-label="Buscar en el menú"
                            />
                            {query ? (
                                <button type="button" onClick={() => setQuery('')} className="absolute right-2 inline-flex h-7 w-7 items-center justify-center rounded-full" aria-label="Limpiar búsqueda">
                                    <IconX size={16} stroke={2} />
                                </button>
                            ) : null}
                        </label>
                    </div>
                    {sections.length > 1 && !query ? (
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
                {filtered.length === 0 ? (
                    <div className="rm-empty mt-10 rounded-3xl px-6 py-14 text-center">
                        <p className="text-base font-semibold">{query ? 'Sin resultados' : 'El menú se está preparando'}</p>
                        <p className="mx-auto mt-1 max-w-xs text-sm text-fg-muted">
                            {query ? `No encontramos productos con “${query}”.` : 'Este local todavía no publica sus productos. Vuelve pronto.'}
                        </p>
                    </div>
                ) : (
                    filtered.map((section) => (
                        <section key={section.anchor} id={section.anchor} className="scroll-mt-36 pt-10">
                            <div className="mb-4 flex items-baseline justify-between gap-4">
                                <h2 className="text-[1.375rem] font-semibold tracking-tight font-display">{section.name}</h2>
                                <span className="text-sm tabular-nums text-fg-muted">
                                    {section.products.length} {section.products.length === 1 ? 'producto' : 'productos'}
                                </span>
                            </div>
                            <ul className="grid gap-3 md:grid-cols-2">
                                {section.products.map((product) => (
                                    <li key={product.id}>
                                        <ProductCard product={product} quantity={quantities?.get(product.id) ?? 0} onOpen={() => setSelected(product)} />
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))
                )}
            </div>

            {selected ? (
                renderSheet
                    ? renderSheet(selected, () => setSelected(null))
                    : <ProductSheet product={selected} hours={menu.location.hours} onClose={() => setSelected(null)} />
            ) : null}
        </>
    );
}

function ProductCard({ product, quantity, onOpen }: { product: PublicMenuProduct; quantity: number; onOpen: () => void }) {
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
                        {money(product.price.amountMinor, product.price.currency)}
                    </span>
                    {soldOut ? <span className="rm-tag rm-tag-muted">Agotado hoy</span> : null}
                    {!soldOut && product.modifierGroups.length > 0 ? <span className="rm-tag">Personalizable</span> : null}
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
                            <span className="text-lg font-semibold tabular-nums">{money(product.price.amountMinor, product.price.currency)}</span>
                            {soldOut ? <span className="rm-tag rm-tag-muted">Agotado hoy</span> : null}
                        </div>
                        {product.description ? (
                            <p className="mt-3 text-[15px] leading-relaxed text-fg-secondary">{product.description}</p>
                        ) : null}
                        {product.modifierGroups.map((group) => (
                            <div key={group.id} className="mt-6">
                                <div className="flex items-baseline justify-between gap-3">
                                    <h3 className="text-sm font-semibold">{group.name}</h3>
                                    <span className={group.minSelect > 0 ? 'rm-tag' : 'rm-tag rm-tag-muted'}>{groupRule(group)}</span>
                                </div>
                                <ul className="rm-options mt-2 overflow-hidden rounded-2xl">
                                    {group.options.map((option) => (
                                        <li key={option.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
                                            <span>{option.name}</span>
                                            <span className="tabular-nums text-fg-secondary">
                                                {option.priceDeltaMinor > 0 ? `+${money(option.priceDeltaMinor, product.price.currency)}` : 'Incluido'}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                        <p className="mt-8 text-center text-xs text-fg-muted">{hours?.open === false ? `${openingLabel(hours)}.` : 'Pide este producto directamente en el local.'}</p>
                    </div>
                </div>
        </SheetFrame>
    );
}

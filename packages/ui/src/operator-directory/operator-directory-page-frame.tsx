'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconChevronUp } from '@tabler/icons-react';
import type { OperatorDirectoryFilterChip } from './types.js';

export type OperatorDirectoryPageFrameProps = {
    breadcrumb?: ReactNode;
    title: string;
    description?: string;
    search: ReactNode;
    stickySearch?: boolean;
    resultsEyebrow?: string;
    resultsLabel: string;
    sortControl?: ReactNode;
    filterChips?: OperatorDirectoryFilterChip[];
    clearFiltersHref?: string;
    clearFiltersLabel?: string;
    children: ReactNode;
    beforeResults?: ReactNode;
};

export function OperatorDirectoryFilterChips({
    chips,
    clearHref,
    clearLabel = 'Limpiar filtros',
}: {
    chips: OperatorDirectoryFilterChip[];
    clearHref?: string;
    clearLabel?: string;
}) {
    if (chips.length === 0) return null;

    return (
        <div className="mt-4 flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
                <Link
                    key={chip.id}
                    href={chip.href}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-bg-subtle px-3 py-1 text-xs font-medium text-fg transition-colors hover:bg-bg-muted"
                >
                    {chip.label}
                    <span className="text-fg-muted" aria-hidden>×</span>
                </Link>
            ))}
            {clearHref ? (
                <Link href={clearHref} className="text-xs font-semibold text-accent-ink hover:underline">
                    {clearLabel}
                </Link>
            ) : null}
        </div>
    );
}

export function OperatorDirectoryPageFrame({
    breadcrumb,
    title,
    description,
    search,
    stickySearch = true,
    resultsEyebrow = 'Resultados',
    resultsLabel,
    sortControl,
    filterChips = [],
    clearFiltersHref,
    clearFiltersLabel,
    children,
    beforeResults,
}: OperatorDirectoryPageFrameProps) {
    const searchRef = useRef<HTMLDivElement>(null);
    const [searchOutOfView, setSearchOutOfView] = useState(false);

    // En móvil el buscador completo ocupa casi toda la pantalla: en vez de dejarlo fijo,
    // mostramos una barra compacta cuando sale de la vista, que vuelve a él al tocarla.
    useEffect(() => {
        const node = searchRef.current;
        if (!stickySearch || !node || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            ([entry]) => setSearchOutOfView(!entry.isIntersecting && entry.boundingClientRect.top < 0),
            { rootMargin: '-64px 0px 0px 0px' },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [stickySearch]);

    const scrollToSearch = () => {
        const node = searchRef.current;
        if (!node) return;
        const top = node.getBoundingClientRect().top + window.scrollY - 80;
        window.scrollTo({ top, behavior: 'smooth' });
    };

    return (
        <div className="container-app py-6 sm:py-10">
            {breadcrumb ? <div className="mb-6">{breadcrumb}</div> : null}

            <div className="mb-6 max-w-2xl">
                <h1 className="text-3xl font-bold tracking-tight text-fg sm:text-4xl">{title}</h1>
                {description ? (
                    <p className="mt-2 text-sm leading-relaxed text-fg-muted sm:text-base">{description}</p>
                ) : null}
            </div>

            <div ref={searchRef} className="mb-6">
                {search}
            </div>

            {stickySearch ? (
                <div
                    aria-hidden={!searchOutOfView}
                    className={`fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top,0px))] z-30 border-b border-border bg-(--bg)/95 px-3 py-2 backdrop-blur-md transition-all duration-200 sm:hidden ${
                        searchOutOfView ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
                    }`}
                >
                    <button
                        type="button"
                        tabIndex={searchOutOfView ? 0 : -1}
                        onClick={scrollToSearch}
                        className="flex h-11 w-full items-center gap-2.5 rounded-card border border-border bg-surface px-3.5 text-left text-sm font-semibold text-fg"
                    >
                        <IconAdjustmentsHorizontal size={18} className="shrink-0 text-fg-muted" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">
                            Buscar y filtrar
                            <span className="ml-2 font-normal text-fg-muted">{resultsLabel}</span>
                        </span>
                        {filterChips.length > 0 ? (
                            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-soft px-1.5 text-[11px] font-bold text-accent-ink">
                                {filterChips.length}
                            </span>
                        ) : null}
                        <IconChevronUp size={16} className="shrink-0 text-fg-muted" aria-hidden />
                    </button>
                </div>
            ) : null}

            {beforeResults}

            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-ink">{resultsEyebrow}</p>
                    <p className="mt-2 text-sm text-fg-muted">{resultsLabel}</p>
                </div>
                {sortControl ? <div className="grid w-full gap-1.5 sm:w-52">{sortControl}</div> : null}
            </div>

            <OperatorDirectoryFilterChips
                chips={filterChips}
                clearHref={clearFiltersHref}
                clearLabel={clearFiltersLabel}
            />

            <div className="mt-6">{children}</div>
        </div>
    );
}

/** Inserta nodos de publicidad inline cada N items en un grid de directorio. */
export function interleaveDirectoryGridItems<T>(
    items: T[],
    renderItem: (item: T, index: number) => ReactNode,
    renderAd: (slotIndex: number) => ReactNode,
    interval = 6,
): ReactNode[] {
    const nodes: ReactNode[] = [];
    let adSlot = 0;

    items.forEach((item, index) => {
        nodes.push(renderItem(item, index));
        if ((index + 1) % interval === 0) {
            nodes.push(renderAd(adSlot));
            adSlot += 1;
        }
    });

    return nodes;
}

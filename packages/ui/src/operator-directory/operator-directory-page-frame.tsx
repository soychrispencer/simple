'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { IconArrowsSort, IconX } from '@tabler/icons-react';
import type { OperatorDirectoryFilterChip } from './types.js';

export type OperatorDirectoryPageFrameProps = {
    title: string;
    /** Cuántos hay, o que se está buscando. */
    status: string;
    search: ReactNode;
    /** Accesos rápidos bajo el buscador (rubros). */
    quick?: ReactNode;
    sort: { value: string; options: ReadonlyArray<{ value: string; label: string }>; onChange: (value: string) => void };
    /** Filtros en uso; tocarlos los quita. */
    filterChips?: OperatorDirectoryFilterChip[];
    clearFiltersHref: string;
    loading: boolean;
    error?: string | null;
    onRetry: () => void;
    empty: boolean;
    children: ReactNode;
};

export function OperatorDirectoryGrid({ children }: { children: ReactNode }) {
    return <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-4">{children}</div>;
}

/** Listado público de mariachis o profesionales: título, buscador y resultados. */
export function OperatorDirectoryPageFrame({
    title, status, search, quick, sort, filterChips = [], clearFiltersHref, loading, error, onRetry, empty, children,
}: OperatorDirectoryPageFrameProps) {
    return (
        <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-5 lg:pt-8">
            <header>
                <h1 className="type-page-title">{title}</h1>
                <div className="mt-1 flex min-h-12 items-center justify-between gap-3">
                    <p className="text-(--fg-muted)" role="status">{status}</p>
                    <label className="simple-chip relative min-w-0 shrink">
                        <IconArrowsSort size={18} className="shrink-0" aria-hidden />
                        <select value={sort.value} onChange={(event) => sort.onChange(event.target.value)} className="min-w-0 cursor-pointer appearance-none bg-transparent outline-none" aria-label="Ordenar">
                            {sort.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </label>
                </div>
            </header>

            {search}
            {quick}

            {filterChips.length > 0 ? (
                <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" role="group" aria-label="Filtros en uso">
                    {filterChips.map((chip) => (
                        <Link key={chip.id} href={chip.href} className="simple-chip simple-chip--ink" aria-label={`Quitar ${chip.label}`}>
                            {chip.label} <IconX size={16} aria-hidden />
                        </Link>
                    ))}
                    {filterChips.length > 1 ? <Link href={clearFiltersHref} className="simple-link px-3">Quitar todo</Link> : null}
                </div>
            ) : null}

            {error ? (
                <div className="simple-card grid justify-items-start gap-2 p-6">
                    <p className="text-xl font-semibold tracking-tight">No pudimos cargar el listado</p>
                    <p className="text-(--fg-muted)">{error}</p>
                    <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={onRetry}>Reintentar</button>
                </div>
            ) : loading ? (
                <OperatorDirectoryGrid>
                    {Array.from({ length: 6 }, (_, index) => <div key={index} className="simple-listing min-h-80 animate-pulse" aria-hidden />)}
                </OperatorDirectoryGrid>
            ) : empty ? (
                <div className="simple-card grid justify-items-start gap-2 p-6">
                    <p className="text-xl font-semibold tracking-tight">Nada con esos filtros</p>
                    <p className="text-(--fg-muted)">Prueba con otra zona o quita algún filtro.</p>
                    {filterChips.length > 0 ? <Link href={clearFiltersHref} className="simple-chip simple-chip--ink mt-2">Ver todos</Link> : null}
                </div>
            ) : children}
        </div>
    );
}

/** Inserta nodos de publicidad cada N elementos del listado. */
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

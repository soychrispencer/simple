'use client';

import { useState, type ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconArrowsSort, IconGridDots, IconList, IconPlayerPlay } from '@tabler/icons-react';

export type MarketplaceListingView = 'feed' | 'grid' | 'list';

export const LISTING_SORT_OPTIONS = [
    { value: 'recent', label: 'Recientes' },
    { value: 'views', label: 'Más vistas' },
    { value: 'price_asc', label: 'Menor precio' },
    { value: 'price_desc', label: 'Mayor precio' },
];

const VIEWS = {
    feed: { label: 'Fotos grandes y videos', icon: IconPlayerPlay },
    grid: { label: 'Tarjetas', icon: IconGridDots },
    list: { label: 'Lista', icon: IconList },
};

export type MarketplaceListingPageProps<Item extends { id: string }> = {
    title: string;
    /** Nada mientras carga. */
    items: Item[] | null;
    failed: boolean;
    onRetry: () => void;
    /** Fichas bajo el título: tipo de publicación u otras secciones. */
    sections?: ReactNode;
    filters: ReactNode;
    /** Filtros en uso, para saberlo sin abrirlos. */
    activeFilters: number;
    sort: string;
    onSortChange: (sort: string) => void;
    view: MarketplaceListingView;
    views: MarketplaceListingView[];
    onViewChange: (view: MarketplaceListingView) => void;
    renderCard: (item: Item, view: MarketplaceListingView) => ReactNode;
    /** Anuncio pagado antes de los resultados. */
    ad?: ReactNode;
    /** Enlace de ayuda al final. */
    footer?: ReactNode;
};

const GRID_CLASS: Record<MarketplaceListingView, string> = {
    feed: 'mx-auto grid max-w-md gap-4 lg:mx-0 lg:max-w-4xl lg:grid-cols-2 lg:gap-5',
    grid: 'grid gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4',
    list: 'grid gap-3 xl:grid-cols-2',
};

/** Listado público: título, cuántas hay, filtros y las publicaciones. */
export function MarketplaceListingPage<Item extends { id: string }>({
    title, items, failed, onRetry, sections, filters, activeFilters, sort, onSortChange, view, views, onViewChange, renderCard, ad, footer,
}: MarketplaceListingPageProps<Item>) {
    const [filtersOpen, setFiltersOpen] = useState(false);
    const count = items?.length ?? 0;
    const status = failed
        ? 'No disponible por ahora'
        : items === null
            ? 'Buscando…'
            : `${count.toLocaleString('es-CL')} ${count === 1 ? 'publicación' : 'publicaciones'}`;

    return (
        <div className="container-app grid grid-cols-[minmax(0,1fr)] gap-4 pt-3 pb-12 lg:gap-6 lg:pt-8">
            <header>
                <h1 className="type-page-title">{title}</h1>
                <div className="mt-1 flex min-h-12 items-center justify-between gap-3">
                    <p className="text-(--fg-muted)" role="status">{status}</p>
                    <div className="flex shrink-0 rounded-full bg-(--surface) p-0.5" role="group" aria-label="Cómo ver las publicaciones">
                        {views.map((key) => {
                            const { label, icon: Icon } = VIEWS[key];
                            return (
                                <button key={key} type="button" className="simple-view" aria-pressed={view === key} aria-label={label} title={label} onClick={() => onViewChange(key)}>
                                    <Icon size={18} aria-hidden />
                                </button>
                            );
                        })}
                    </div>
                </div>
            </header>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:flex lg:items-center lg:justify-between">
                {sections ? <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad) lg:mx-0 lg:px-0">{sections}</div> : null}
                <div className="flex shrink-0 items-center gap-2">
                <button type="button" className="simple-chip lg:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
                    <IconAdjustmentsHorizontal size={18} aria-hidden /> Filtros
                    {activeFilters > 0 ? <span className="simple-chip__count">{activeFilters}</span> : null}
                </button>
                <label className="simple-chip relative min-w-0 shrink">
                    <IconArrowsSort size={18} className="shrink-0" aria-hidden />
                    <select value={sort} onChange={(event) => onSortChange(event.target.value)} className="min-w-0 cursor-pointer appearance-none bg-transparent outline-none" aria-label="Ordenar">
                        {LISTING_SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                </label>
                </div>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6">
                <aside className={`simple-card p-5 lg:sticky lg:top-24 lg:block lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto ${filtersOpen ? '' : 'hidden'}`} aria-label="Filtros">
                    {filters}
                </aside>

                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
                    {ad}
                    {failed ? (
                        <div className="simple-card grid justify-items-start gap-2 p-6">
                            <p className="text-xl font-semibold tracking-tight">No pudimos cargar las publicaciones</p>
                            <p className="text-(--fg-muted)">Revisa tu conexión e inténtalo de nuevo.</p>
                            <button type="button" className="simple-chip simple-chip--ink mt-2" onClick={onRetry}>Reintentar</button>
                        </div>
                    ) : items === null ? (
                        <div className={GRID_CLASS[view]} aria-hidden>
                            {Array.from({ length: 6 }, (_, index) => <div key={index} className={`simple-listing animate-pulse ${view === 'list' ? 'min-h-34' : 'min-h-80'}`} />)}
                        </div>
                    ) : count === 0 ? (
                        <div className="simple-card grid gap-1 p-6">
                            <p className="text-xl font-semibold tracking-tight">Nada con esos filtros</p>
                            <p className="text-(--fg-muted)">Prueba con otra comuna o quita algún filtro.</p>
                        </div>
                    ) : (
                        <div className={GRID_CLASS[view]}>
                            {items.map((item) => <div key={item.id} className="grid min-w-0">{renderCard(item, view)}</div>)}
                        </div>
                    )}
                    {footer}
                </div>
            </div>
        </div>
    );
}

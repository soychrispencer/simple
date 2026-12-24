import Link from 'next/link';
import {
    IconCalendarEvent, IconChevronLeft, IconChevronRight, IconHourglass, IconLayoutColumns, IconLayoutGrid, IconLayoutList, IconRepeat, IconSearch,
} from '@tabler/icons-react';
import { capitalize, type ViewMode } from './agenda-helpers';

type AgendaToolbarProps = {
    title: string;
    view: ViewMode;
    waitlistCount: number;
    seriesCount: number;
    onlySeries: boolean;
    searchOpen: boolean;
    filtersActive: boolean;
    onViewChange: (view: ViewMode) => void;
    onOpenWaitlist: () => void;
    onToggleSearch: () => void;
    onToggleSeries: () => void;
    onToday: () => void;
    onPrevious: () => void;
    onNext: () => void;
};

export function AgendaToolbar({
    title, view, waitlistCount, seriesCount, onlySeries, searchOpen, filtersActive,
    onViewChange, onOpenWaitlist, onToggleSearch, onToggleSeries, onToday, onPrevious, onNext,
}: AgendaToolbarProps) {
    return (
        <div className="flex flex-col gap-3 mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:mb-6">
            {/* shrink-0: son los controles los que pasan a otra línea, no el rango de fechas el que se corta. */}
            <div className="min-w-0 flex items-center justify-between gap-3 sm:block sm:shrink-0">
                <div className="min-w-0">
                    <h1 className="type-page-title agenda-panel-fg">Agenda</h1>
                    <p className="text-sm mt-0.5 truncate agenda-panel-muted">
                        {/* Solo la primera letra en mayúscula: "sábado, 5 de diciembre", no "Sábado, 5 De Diciembre". */}
                        {capitalize(title)}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:hidden">
                <button
                    type="button"
                    onClick={() => onOpenWaitlist()}
                    aria-label={`Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`}
                    className="agenda-panel-search-btn relative flex h-10 w-10 shrink-0 items-center justify-center rounded-button border transition-colors active:bg-(--bg-subtle)"
                >
                    <IconHourglass size={18} aria-hidden />
                    {waitlistCount > 0 && (
                        <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-(--accent) px-1 text-2xs font-bold leading-4 text-(--accent-contrast)">{waitlistCount}</span>
                    )}
                </button>
                {/* Mobile search (collapses to icon-only inline with title) */}
                <button
                    type="button"
                    onClick={() => onToggleSearch()}
                    aria-pressed={searchOpen}
                    aria-label="Buscar y filtrar"
                    className={`sm:hidden relative w-10 h-10 rounded-xl flex items-center justify-center border transition-colors active:bg-(--bg-subtle) shrink-0 ${searchOpen || filtersActive ? 'agenda-panel-search-btn--active' : 'agenda-panel-search-btn'}`}
                >
                    <IconSearch size={18} />
                    {filtersActive && !searchOpen && (
                        <span className="agenda-panel-accent-dot absolute top-1.5 right-1.5 w-2 h-2 rounded-full" />
                    )}
                </button>
                </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                <button
                    type="button"
                    onClick={() => onOpenWaitlist()}
                    aria-label={`Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`}
                    title="Lista de espera"
                    className="agenda-panel-btn-outline hidden items-center gap-1.5 border px-3 sm:inline-flex justify-center h-9 rounded-button text-sm font-medium"
                >
                    <IconHourglass size={14} aria-hidden />
                    <span>Lista de espera</span>
                    {waitlistCount > 0 && (
                        <span className="rounded-full bg-(--accent-soft) px-1.5 text-2xs font-bold text-(--accent-ink)">{waitlistCount}</span>
                    )}
                </button>
                <Link
                    href="/panel/configuracion/integraciones"
                    aria-label="Calendarios"
                    title="Calendarios"
                    className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-3 justify-center h-9 rounded-button text-sm font-medium"
                >
                    {/* En móvil solo el ícono, para que la fila de controles quepa en una línea. */}
                    <IconCalendarEvent size={14} aria-hidden /> <span className="hidden sm:inline">Calendarios</span>
                </Link>
                {/* En móvil solo texto: con las series, la fila no cabía en una línea. */}
                <div className="agenda-panel-view-toggle flex rounded-lg border overflow-hidden">
                    <button
                        onClick={() => onViewChange('day')}
                        aria-pressed={view === 'day'}
                        aria-label="Vista día"
                        className={`px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'day' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutList size={14} className="hidden sm:block" /> <span>Día</span>
                    </button>
                    <button
                        onClick={() => onViewChange('week')}
                        aria-pressed={view === 'week'}
                        aria-label="Vista semana"
                        className={`hidden sm:flex px-3 py-1.5 text-xs items-center gap-1.5 transition-colors ${view === 'week' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutColumns size={13} /> Semana
                    </button>
                    <button
                        onClick={() => onViewChange('month')}
                        aria-pressed={view === 'month'}
                        aria-label="Vista mes"
                        className={`px-2.5 sm:px-3 py-2 sm:py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'month' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutGrid size={14} className="hidden sm:block" /> <span>Mes</span>
                    </button>
                </div>
                {/* Desktop search */}
                <button
                    type="button"
                    onClick={() => onToggleSearch()}
                    aria-pressed={searchOpen}
                    aria-label="Buscar y filtrar"
                    className={`hidden sm:flex relative w-8 h-8 rounded-lg items-center justify-center border transition-colors hover:bg-(--bg-subtle) ${searchOpen || filtersActive ? 'agenda-panel-search-btn--active' : 'agenda-panel-search-btn'}`}
                >
                    <IconSearch size={14} />
                    {filtersActive && !searchOpen && (
                        <span className="agenda-panel-accent-dot absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full" />
                    )}
                </button>
                {seriesCount > 0 && (
                    <button
                        type="button"
                        onClick={() => onToggleSeries()}
                        aria-pressed={onlySeries}
                        title={onlySeries ? 'Mostrar todas' : 'Ver solo series recurrentes'}
                        aria-label={onlySeries ? 'Mostrar todas las citas' : 'Ver solo series recurrentes'}
                        className={`px-3 py-2 sm:py-1.5 rounded-button text-xs border flex items-center gap-1.5 transition-colors ${onlySeries ? 'agenda-panel-chip--active' : 'agenda-panel-chip'}`}
                    >
                        <IconRepeat size={14} />
                        <span className="hidden sm:inline">{onlySeries ? 'Solo series' : 'Series'}</span>
                    </button>
                )}
                <button onClick={onToday} className="agenda-panel-btn-outline px-2.5 sm:px-3 border transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-9 rounded-button text-sm font-medium">
                    Hoy
                </button>
                <button
                    onClick={onPrevious}
                    aria-label="Anterior"
                    className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                >
                    <IconChevronLeft size={16} />
                </button>
                <button
                    onClick={onNext}
                    aria-label="Siguiente"
                    className="agenda-panel-btn-muted w-9 h-9 sm:w-8 sm:h-8 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                >
                    <IconChevronRight size={16} />
                </button>
                {/* "Nueva cita" vive en el header (≥ lg) y en la barra inferior (< lg). */}
            </div>
        </div>
    );
}

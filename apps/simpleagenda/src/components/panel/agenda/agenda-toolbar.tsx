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

/** Controles de Agenda desde tablet; el celular usa AgendaMobileHeader. */
export function AgendaToolbar({
    title, view, waitlistCount, seriesCount, onlySeries, searchOpen, filtersActive,
    onViewChange, onOpenWaitlist, onToggleSearch, onToggleSeries, onToday, onPrevious, onNext,
}: AgendaToolbarProps) {
    return (
        <div className="mb-6 hidden items-center justify-between gap-4 sm:flex">
            {/* shrink-0: son los controles los que pasan a otra línea, no el rango de fechas el que se corta. */}
            <div className="min-w-0 shrink-0">
                <h1 className="type-page-title agenda-panel-fg">Agenda</h1>
                <p className="text-sm mt-0.5 truncate agenda-panel-muted">
                    {/* Solo la primera letra en mayúscula: "sábado, 5 de diciembre", no "Sábado, 5 De Diciembre". */}
                    {capitalize(title)}
                </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap justify-end">
                <button
                    type="button"
                    onClick={() => onOpenWaitlist()}
                    aria-label={`Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`}
                    title="Lista de espera"
                    className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-3 justify-center h-9 rounded-button text-sm font-medium"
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
                    <IconCalendarEvent size={14} aria-hidden /> <span>Calendarios</span>
                </Link>
                <div className="agenda-panel-view-toggle flex rounded-lg border overflow-hidden">
                    <button
                        onClick={() => onViewChange('day')}
                        aria-pressed={view === 'day'}
                        aria-label="Vista día"
                        className={`px-3 py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'day' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutList size={14} /> <span>Día</span>
                    </button>
                    <button
                        onClick={() => onViewChange('week')}
                        aria-pressed={view === 'week'}
                        aria-label="Vista semana"
                        className={`flex px-3 py-1.5 text-xs items-center gap-1.5 transition-colors ${view === 'week' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutColumns size={13} /> Semana
                    </button>
                    <button
                        onClick={() => onViewChange('month')}
                        aria-pressed={view === 'month'}
                        aria-label="Vista mes"
                        className={`px-3 py-1.5 text-xs flex items-center gap-1.5 transition-colors ${view === 'month' ? 'agenda-panel-view-btn--active' : 'agenda-panel-view-btn'}`}
                    >
                        <IconLayoutGrid size={14} /> <span>Mes</span>
                    </button>
                </div>
                {/* Desktop search */}
                <button
                    type="button"
                    onClick={() => onToggleSearch()}
                    aria-pressed={searchOpen}
                    aria-label="Buscar y filtrar"
                    className={`flex relative w-8 h-8 rounded-lg items-center justify-center border transition-colors hover:bg-(--bg-subtle) ${searchOpen || filtersActive ? 'agenda-panel-search-btn--active' : 'agenda-panel-search-btn'}`}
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
                        className={`px-3 py-1.5 rounded-button text-xs border flex items-center gap-1.5 transition-colors ${onlySeries ? 'agenda-panel-chip--active' : 'agenda-panel-chip'}`}
                    >
                        <IconRepeat size={14} />
                        <span>{onlySeries ? 'Solo series' : 'Series'}</span>
                    </button>
                )}
                <button onClick={onToday} className="agenda-panel-btn-outline px-3 border transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-9 rounded-button text-sm font-medium">
                    Hoy
                </button>
                <button
                    onClick={onPrevious}
                    aria-label="Anterior"
                    className="agenda-panel-btn-muted w-9 h-9 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                >
                    <IconChevronLeft size={16} />
                </button>
                <button
                    onClick={onNext}
                    aria-label="Siguiente"
                    className="agenda-panel-btn-muted w-9 h-9 rounded-button flex items-center justify-center border transition-colors hover:bg-(--bg-subtle)"
                >
                    <IconChevronRight size={16} />
                </button>
                {/* "Nueva cita" vive en el header (≥ lg) y en la barra inferior (< lg). */}
            </div>
        </div>
    );
}

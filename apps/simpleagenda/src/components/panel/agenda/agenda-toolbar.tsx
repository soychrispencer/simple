import Link from 'next/link';
import { IconCalendarEvent, IconChevronLeft, IconChevronRight, IconHourglass, IconPlus, IconRepeat, IconSearch } from '@tabler/icons-react';
import type { ViewMode } from './agenda-helpers';

const VIEWS: Array<{ key: ViewMode; label: string }> = [
    { key: 'day', label: 'Día' },
    { key: 'week', label: 'Semana' },
    { key: 'month', label: 'Mes' },
];

type AgendaToolbarProps = {
    title: string;
    view: ViewMode;
    waitlistCount: number;
    seriesCount: number;
    onlySeries: boolean;
    searchOpen: boolean;
    filtersActive: boolean;
    onViewChange: (view: ViewMode) => void;
    onCreate: () => void;
    onOpenWaitlist: () => void;
    onToggleSearch: () => void;
    onToggleSeries: () => void;
    onToday: () => void;
    onPrevious: () => void;
    onNext: () => void;
};

/** Encabezado de Agenda desde tablet; el celular usa AgendaMobileHeader. */
export function AgendaToolbar({
    title, view, waitlistCount, seriesCount, onlySeries, searchOpen, filtersActive,
    onViewChange, onCreate, onOpenWaitlist, onToggleSearch, onToggleSeries, onToday, onPrevious, onNext,
}: AgendaToolbarProps) {
    const waitlistLabel = `Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`;
    return (
        <header className="mb-5 hidden sm:block">
            <div className="panel-title-row flex items-start justify-between gap-4">
                <h1 className="type-page-title min-w-0">{title}</h1>
                <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={onToggleSearch} aria-pressed={searchOpen} aria-label="Buscar y filtrar" title="Buscar y filtrar" className="simple-round">
                        <IconSearch size={20} aria-hidden />
                        {filtersActive && !searchOpen ? <span className="simple-count simple-count--dot" /> : null}
                    </button>
                    <button type="button" onClick={onOpenWaitlist} aria-label={waitlistLabel} title="Lista de espera" className="simple-round">
                        <IconHourglass size={20} aria-hidden />
                        {waitlistCount > 0 ? <span className="simple-count">{waitlistCount}</span> : null}
                    </button>
                    <Link href="/panel/configuracion/integraciones" aria-label="Conectar calendarios" title="Conectar calendarios" className="simple-round">
                        <IconCalendarEvent size={20} aria-hidden />
                    </Link>
                    {/* En tablet, «Nueva» está en la barra de abajo. */}
                    <button type="button" onClick={onCreate} className="simple-chip simple-chip--ink hidden lg:inline-flex">
                        <IconPlus size={18} aria-hidden /> Nueva cita
                    </button>
                </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-4">
                <div className="flex gap-2" role="group" aria-label="Vista">
                    {VIEWS.map(({ key, label }) => (
                        <button key={key} type="button" aria-pressed={view === key} onClick={() => onViewChange(key)} className="simple-chip">{label}</button>
                    ))}
                    {seriesCount > 0 ? (
                        <button type="button" onClick={onToggleSeries} aria-pressed={onlySeries} title={onlySeries ? 'Mostrar todas' : 'Ver solo las que se repiten'} className="simple-chip">
                            <IconRepeat size={18} aria-hidden /> Se repiten
                        </button>
                    ) : null}
                </div>
                <div className="flex gap-2">
                    <button type="button" onClick={onToday} className="simple-chip">Hoy</button>
                    <button type="button" onClick={onPrevious} aria-label="Anterior" className="simple-round"><IconChevronLeft size={20} aria-hidden /></button>
                    <button type="button" onClick={onNext} aria-label="Siguiente" className="simple-round"><IconChevronRight size={20} aria-hidden /></button>
                </div>
            </div>
        </header>
    );
}

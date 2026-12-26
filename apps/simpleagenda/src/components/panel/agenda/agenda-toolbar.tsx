import { IconCalendarEvent, IconHourglass, IconRepeat, IconSearch, IconX } from '@tabler/icons-react';
import { SimpleDateNav, SimpleMenu } from '@simple/ui/layout';
import { PanelPageHeader } from '@simple/ui/panel';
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
    onViewChange, onOpenWaitlist, onToggleSearch, onToggleSeries, onToday, onPrevious, onNext,
}: AgendaToolbarProps) {
    const waitlistLabel = `Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`;
    return (
        <PanelPageHeader
            className="hidden sm:block"
            title={title}
            filters={(
                <>
                    <div className="simple-group" role="group" aria-label="Vista">
                        {VIEWS.map(({ key, label }) => (
                            <button key={key} type="button" aria-pressed={view === key} onClick={() => onViewChange(key)} className="simple-chip">{label}</button>
                        ))}
                    </div>
                    {/* Lo que se elige en «Más opciones» queda a la vista mientras está puesto. */}
                    {onlySeries ? <button type="button" onClick={onToggleSeries} aria-pressed className="simple-chip" aria-label="Mostrar todas las citas">Se repiten <IconX size={16} aria-hidden /></button> : null}
                    {filtersActive && !searchOpen ? <button type="button" onClick={onToggleSearch} aria-pressed className="simple-chip"><IconSearch size={18} aria-hidden /> Con filtros</button> : null}
                </>
            )}
            actions={(
                <>
                    <button type="button" onClick={onOpenWaitlist} aria-label={waitlistLabel} className="simple-chip">
                        <IconHourglass size={18} aria-hidden /> Lista de espera
                        {waitlistCount > 0 ? <span className="simple-chip__count">{waitlistCount}</span> : null}
                    </button>
                    <SimpleDateNav onPrevious={onPrevious} onToday={onToday} onNext={onNext} />
                    <SimpleMenu
                        label="Más opciones de la agenda"
                        soft={false}
                        items={[
                            { label: searchOpen ? 'Cerrar la búsqueda' : 'Buscar y filtrar', icon: <IconSearch size={18} aria-hidden />, onSelect: onToggleSearch },
                            seriesCount > 0 && !onlySeries && { label: 'Ver solo las que se repiten', icon: <IconRepeat size={18} aria-hidden />, onSelect: onToggleSeries },
                            { label: 'Conectar calendario', icon: <IconCalendarEvent size={18} aria-hidden />, href: '/panel/configuracion/integraciones' },
                        ]}
                    />
                </>
            )}
        />
    );
}

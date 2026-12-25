import { IconChevronLeft, IconChevronRight, IconSearch } from '@tabler/icons-react';
import { localDateKey } from '@simple/utils';
import { addDays, capitalize, getWeekStart, type ViewMode } from './agenda-helpers';
import { PanelPageHeader, PanelWeekStrip } from '@simple/ui/panel';
import type { AgendaCalendar } from './use-agenda-calendar';

type AgendaMobileHeaderProps = {
    view: ViewMode;
    day: Date;
    month: Date;
    calendar: AgendaCalendar;
    waitlistCount: number;
    searchOpen: boolean;
    filtersActive: boolean;
    onViewChange: (view: ViewMode) => void;
    onDayChange: (day: Date) => void;
    onMove: (step: 1 | -1) => void;
    onToday: () => void;
    onToggleSearch: () => void;
    onOpenWaitlist: () => void;
};

/** Encabezado de Agenda en el celular: el día en grande y la semana para tocar. */
export function AgendaMobileHeader({
    view, day, month, calendar, waitlistCount, searchOpen, filtersActive,
    onViewChange, onDayChange, onMove, onToday, onToggleSearch, onOpenWaitlist,
}: AgendaMobileHeaderProps) {
    const isMonth = view === 'month';
    const shown = isMonth ? month : day;
    const isToday = localDateKey(day) === calendar.todayKey;
    const monthLabel = capitalize(shown.toLocaleDateString('es-CL', { month: 'long', year: 'numeric' }));
    const title = isMonth
        ? capitalize(month.toLocaleDateString('es-CL', { month: 'long' }))
        : isToday ? 'Hoy' : capitalize(day.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric' }));

    return (
        <header className="mb-4 sm:hidden">
            <PanelPageHeader
                className="mb-0!"
                title={title}
                actions={(
                    <>
                    <button type="button" onClick={onOpenWaitlist} className="simple-chip" aria-label={`Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`}>
                        Espera
                        {waitlistCount > 0 ? <span className="simple-chip__count">{waitlistCount}</span> : null}
                    </button>
                    <button type="button" onClick={onToggleSearch} className="simple-round simple-round--quiet" aria-pressed={searchOpen} aria-label="Buscar y filtrar">
                        <IconSearch size={20} aria-hidden />
                        {filtersActive && !searchOpen ? <span className="simple-count simple-count--dot" /> : null}
                    </button>
                    </>
                )}
            />

            <div className="mt-4 flex items-center justify-between gap-2">
                <p className="min-w-0 truncate text-(--fg-muted)">{isMonth ? shown.getFullYear() : monthLabel}</p>
                <div className="flex shrink-0 items-center">
                    {!isToday || isMonth ? <button type="button" onClick={onToday} className="simple-link px-2">Hoy</button> : null}
                    <button type="button" onClick={() => onViewChange(isMonth ? 'day' : 'month')} className="simple-link px-2">{isMonth ? 'Ver día' : 'Ver mes'}</button>
                    <button type="button" onClick={() => (isMonth ? onMove(-1) : onDayChange(addDays(day, -7)))} className="simple-link w-11" aria-label={isMonth ? 'Mes anterior' : 'Semana anterior'}>
                        <IconChevronLeft size={20} aria-hidden />
                    </button>
                    <button type="button" onClick={() => (isMonth ? onMove(1) : onDayChange(addDays(day, 7)))} className="simple-link w-11" aria-label={isMonth ? 'Mes siguiente' : 'Semana siguiente'}>
                        <IconChevronRight size={20} aria-hidden />
                    </button>
                </div>
            </div>

            {isMonth ? null : (
                <PanelWeekStrip weekStart={getWeekStart(day)} selectedKey={localDateKey(day)} todayKey={calendar.todayKey} countOn={calendar.countOn} unit={['cita', 'citas']} onPick={onDayChange} compact className="mt-2" />
            )}
        </header>
    );
}

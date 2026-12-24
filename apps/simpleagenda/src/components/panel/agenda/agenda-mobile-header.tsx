import { IconChevronLeft, IconChevronRight, IconHourglass, IconSearch } from '@tabler/icons-react';
import { localDateKey } from '@simple/utils';
import { addDays, capitalize, getWeekStart, type ViewMode } from './agenda-helpers';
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
    const weekStart = getWeekStart(day);
    const week = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

    return (
        <header className="mb-4 sm:hidden">
            <div className="flex items-center justify-between gap-3">
                <h1 className="type-page-title min-w-0">{title}</h1>
                <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={onOpenWaitlist} className="simple-round" aria-label={`Lista de espera${waitlistCount > 0 ? ` (${waitlistCount})` : ''}`}>
                        <IconHourglass size={20} aria-hidden />
                        {waitlistCount > 0 ? <span className="simple-count">{waitlistCount}</span> : null}
                    </button>
                    <button type="button" onClick={onToggleSearch} className="simple-round" aria-pressed={searchOpen} aria-label="Buscar y filtrar">
                        <IconSearch size={20} aria-hidden />
                        {filtersActive && !searchOpen ? <span className="simple-count simple-count--dot" /> : null}
                    </button>
                </div>
            </div>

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
                <div className="mt-2 flex gap-1.5" role="group" aria-label="Elegir día">
                    {week.map((date) => {
                        const key = localDateKey(date);
                        const count = calendar.appointmentsOn(key).length + calendar.groupsOn(key).length;
                        return (
                            <button
                                key={key}
                                type="button"
                                className="simple-day"
                                aria-pressed={key === localDateKey(day)}
                                aria-current={key === calendar.todayKey ? 'date' : undefined}
                                aria-label={`${date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}${count > 0 ? `, ${count} ${count === 1 ? 'cita' : 'citas'}` : ''}`}
                                onClick={() => onDayChange(date)}
                            >
                                {date.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '')}
                                <strong>{date.getDate()}</strong>
                                <span className="simple-day__mark" data-busy={count > 0 || undefined} aria-hidden />
                            </button>
                        );
                    })}
                </div>
            )}
        </header>
    );
}

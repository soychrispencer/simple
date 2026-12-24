import { localDateKey } from '@simple/utils';
import { addDays } from './agenda-helpers';
import type { AgendaCalendar } from './use-agenda-calendar';

/** Los siete días de una semana para tocar, con un punto en los que tienen citas. */
export function AgendaWeekStrip({ weekStart, selectedKey, calendar, onPick, className }: {
    weekStart: Date;
    selectedKey: string;
    calendar: AgendaCalendar;
    onPick: (day: Date) => void;
    className: string;
}) {
    return (
        <div className={className} role="group" aria-label="Elegir día">
            {Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)).map((date) => {
                const key = localDateKey(date);
                const count = calendar.appointmentsOn(key).length + calendar.groupsOn(key).length;
                return (
                    <button
                        key={key}
                        type="button"
                        className="simple-day"
                        aria-pressed={key === selectedKey}
                        aria-current={key === calendar.todayKey ? 'date' : undefined}
                        aria-label={`${date.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}${count > 0 ? `, ${count} ${count === 1 ? 'cita' : 'citas'}` : ''}`}
                        onClick={() => onPick(date)}
                    >
                        {date.toLocaleDateString('es-CL', { weekday: 'short' }).replace('.', '')}
                        <strong>{date.getDate()}</strong>
                        <span className="simple-day__mark" data-busy={count > 0 || undefined} aria-hidden />
                    </button>
                );
            })}
        </div>
    );
}

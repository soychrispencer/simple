import { localDateKey } from '@simple/utils';
import { getMonthGridDays } from './agenda-helpers';
import type { AgendaCalendar } from './use-agenda-calendar';

const DAY_HEADERS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

/** Mes en el celular: cada día con su número de citas; tocar un día abre su lista. */
export function AgendaMonthMobile({ month, calendar, onPickDay }: { month: Date; calendar: AgendaCalendar; onPickDay: (day: Date) => void }) {
    return (
        <div className="simple-card px-2 py-4">
            <div className="grid grid-cols-7 text-center text-sm text-(--fg-muted)" aria-hidden>
                {DAY_HEADERS.map((label) => <span key={label}>{label}</span>)}
            </div>
            <div className="mt-2 grid grid-cols-7 gap-y-1">
                {getMonthGridDays(month).map((day) => {
                    const key = localDateKey(day);
                    if (day.getMonth() !== month.getMonth()) return <span key={key} />;
                    const count = calendar.appointmentsOn(key).length + calendar.groupsOn(key).length;
                    const date = day.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
                    return (
                        <button
                            key={key}
                            type="button"
                            className="simple-month-day"
                            data-busy={count > 0 || undefined}
                            aria-current={key === calendar.todayKey ? 'date' : undefined}
                            aria-label={count > 0 ? `${date}, ${count} ${count === 1 ? 'cita' : 'citas'}` : date}
                            onClick={() => onPickDay(day)}
                        >
                            {day.getDate()}
                            {count > 0 ? <small>{count}</small> : null}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

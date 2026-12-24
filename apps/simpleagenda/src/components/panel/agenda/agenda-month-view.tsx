import { localDateKey } from '@simple/utils';
import { appointmentDetail, getMonthGridDays } from './agenda-helpers';
import type { AgendaViewProps } from './use-agenda-calendar';

const DAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function AgendaMonthView({
    month, calendar, services, loading, onOpenDay, onOpenSlot, onSelectAppointment, onOpenGroup,
}: Omit<AgendaViewProps, 'onSelectBlock' | 'onAttended'> & { month: Date }) {
    return (
        <section className="simple-card p-5" aria-label="Mes">
            <div className="grid grid-cols-7 gap-1.5 pb-3 text-sm text-(--fg-muted)">
                {DAY_HEADERS.map((day) => <div key={day} className="pl-3">{day}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
                {getMonthGridDays(month).map((day) => {
                    const key = localDateKey(day);
                    const items = [
                        ...calendar.groupsOn(key).map((session) => ({ kind: 'group' as const, startsAt: session.startsAt, session })),
                        ...calendar.appointmentsOn(key).map((appt) => ({ kind: 'appointment' as const, startsAt: appt.startsAt, appt })),
                    ].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
                    return (
                        <div key={key} className="agenda-month-cell" data-outside={day.getMonth() !== month.getMonth() || undefined} onClick={() => onOpenSlot(day)}>
                            <button
                                type="button"
                                className="agenda-month-cell__day"
                                aria-current={key === calendar.todayKey ? 'date' : undefined}
                                aria-label={`Ver el ${day.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' })}`}
                                onClick={(event) => { event.stopPropagation(); onOpenDay(day); }}
                            >
                                {day.getDate()}
                            </button>
                            {loading ? null : items.slice(0, 3).map((item) => {
                                const time = calendar.timeLabel(item.startsAt);
                                if (item.kind === 'group') {
                                    const { service } = item.session;
                                    return (
                                        <button key={`${service.id}-${item.startsAt}`} type="button" title={`${time}, ${service.name}`} onClick={(event) => { event.stopPropagation(); onOpenGroup(item.session); }} className="agenda-event agenda-event--line agenda-event--group">
                                            <strong>{time}</strong> {service.name}
                                        </button>
                                    );
                                }
                                const name = item.appt.clientName ?? item.appt.client?.firstName ?? '—';
                                return (
                                    <button key={item.appt.id} type="button" title={`${time}, ${name}: ${appointmentDetail(item.appt, services)}`} onClick={(event) => { event.stopPropagation(); onSelectAppointment(item.appt); }} className="agenda-event agenda-event--line" data-status={item.appt.status}>
                                        <strong>{time}</strong> {name}
                                    </button>
                                );
                            })}
                            {!loading && items.length > 3 ? <span className="pl-2 text-sm text-(--fg-muted)">{items.length - 3} más</span> : null}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

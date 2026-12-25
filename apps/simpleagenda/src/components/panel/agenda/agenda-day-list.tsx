import { IconBan, IconCheck, IconPlus, IconUsersGroup, IconVideo } from '@tabler/icons-react';
import { localDateKey } from '@simple/utils';
import { SimpleAction, SimpleLoading } from '@simple/ui/layout';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { appointmentDetail, dayTimeline, minutesLabel } from './agenda-helpers';
import type { AgendaViewProps } from './use-agenda-calendar';

/** El día como lista, para el celular: citas, sesiones, bloqueos y los espacios libres entre ellas. */
export function AgendaDayList({
    date, calendar, services, loading, onOpenSlot, onSelectAppointment, onSelectBlock, onOpenGroup,
}: AgendaViewProps & { date: Date }) {
    const vocab = useAgendaVocab();
    const dayKey = localDateKey(date);

    if (loading) return <div className="simple-card flex justify-center py-16"><SimpleLoading label="Cargando el día" /></div>;

    const nowMinutes = dayKey === calendar.todayKey ? calendar.tzMinutes(new Date()) : null;
    const isPast = dayKey < calendar.todayKey;
    const items = dayTimeline([
        ...calendar.appointmentsOn(dayKey).map((appt) => {
            const start = calendar.tzMinutes(appt.startsAt);
            return { kind: 'appointment' as const, id: appt.id, start, end: start + appt.durationMinutes, busy: appt.status !== 'cancelled', appt };
        }),
        ...calendar.groupsOn(dayKey).map((session) => {
            const start = calendar.tzMinutes(session.startsAt);
            return { kind: 'group' as const, id: `${session.service.id}-${session.startsAt}`, start, end: start + session.service.durationMinutes, busy: true, session };
        }),
        ...calendar.blocksOn(dayKey).map(({ slot, startMin, endMin }) => ({ kind: 'block' as const, id: slot.id, start: startMin, end: endMin, busy: true, slot })),
    ], isPast ? null : nowMinutes ?? 0);

    if (items.length === 0) {
        const nothingToBook = services.every((service) => service.isActive === false);
        return (
            <div className="simple-card p-6">
                <h2 className="type-section-title">{isPast ? 'No hubo citas' : 'Día libre'}</h2>
                <p className="mb-6 mt-2 text-(--fg-muted)">
                    {nothingToBook ? 'Todavía no pueden reservarte online. Crea un servicio y publica tu enlace.' : isPast ? 'Este día quedó sin citas.' : 'No tienes citas este día.'}
                </p>
                {isPast ? null : <SimpleAction onClick={() => onOpenSlot(date)}>Agendar o bloquear</SimpleAction>}
            </div>
        );
    }

    return (
        <ol className="simple-card px-5 py-2">
            {items.map((item) => {
                const time = minutesLabel(item.start);
                if (item.kind === 'free') {
                    return (
                        <li key={item.id} className="simple-row">
                            <button type="button" className="simple-row__main text-(--fg-muted)" onClick={() => onOpenSlot(date, item.start / 60)} aria-label={`Agendar o bloquear a las ${time}`}>
                                <span className="simple-row__lead font-normal">{time}</span>
                                <span className="min-w-0 flex-1">Libre hasta las {minutesLabel(item.end)}</span>
                                <span className="simple-round simple-round--muted text-(--fg)"><IconPlus size={20} aria-hidden /></span>
                            </button>
                        </li>
                    );
                }
                if (item.kind === 'block') {
                    return (
                        <li key={item.id} className="simple-row">
                            <button type="button" className="simple-row__main" onClick={() => onSelectBlock(item.slot)}>
                                <span className="simple-row__lead">{time}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{item.slot.reason || 'Bloqueado'}</span>
                                    <span className="simple-row__detail">Bloqueado hasta las {minutesLabel(item.end)}</span>
                                </span>
                                <IconBan size={20} className="mr-3.5 shrink-0 text-(--fg-muted)" aria-hidden />
                            </button>
                        </li>
                    );
                }
                if (item.kind === 'group') {
                    const { service, startsAt } = item.session;
                    return (
                        <li key={item.id} className="simple-row">
                            <button type="button" className="simple-row__main" onClick={() => onOpenGroup(item.session)}>
                                <span className="simple-row__lead">{time}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{service.name}</span>
                                    <span className="simple-row__detail">{calendar.groupBookings(service.id, startsAt)} de {service.capacity} cupos</span>
                                </span>
                                <IconUsersGroup size={20} className="mr-3.5 shrink-0 text-(--fg-muted)" aria-hidden />
                            </button>
                        </li>
                    );
                }
                const { appt } = item;
                const current = nowMinutes !== null && item.busy && appt.status !== 'completed' && appt.status !== 'no_show' && item.start <= nowMinutes && item.end > nowMinutes;
                const detail = appointmentDetail(appt, services);
                return (
                    <li key={item.id} className="simple-row" data-current={current || undefined} data-off={!item.busy || undefined}>
                        <button type="button" className="simple-row__main" onClick={() => onSelectAppointment(appt)}>
                            <span className="simple-row__lead">{time}</span>
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{appt.clientName ?? `${vocab.client} sin nombre`}</span>
                                <span className="simple-row__detail">{current ? `Ahora, hasta las ${minutesLabel(item.end)}` : detail}</span>
                            </span>
                            {appt.status === 'completed' || appt.clientConfirmedAt ? (
                                <IconCheck size={20} className="mr-3.5 shrink-0" title={appt.status === 'completed' ? 'Asistió' : 'Confirmó asistencia'} aria-label={appt.status === 'completed' ? 'Asistió' : 'Confirmó asistencia'} />
                            ) : appt.modality === 'online' ? (
                                <IconVideo size={20} className="mr-3.5 shrink-0" title="Online" aria-label="Online" />
                            ) : null}
                        </button>
                    </li>
                );
            })}
            {isPast ? null : (
                <li className="simple-row">
                    <button type="button" className="simple-row__main text-(--fg-muted)" onClick={() => onOpenSlot(date)}>
                        <span className="min-w-0 flex-1">Agendar o bloquear otra hora</span>
                        <span className="simple-round simple-round--muted text-(--fg)"><IconPlus size={20} aria-hidden /></span>
                    </button>
                </li>
            )}
        </ol>
    );
}

import { localDateKey } from '@simple/utils';
import { IconBan, IconCheck, IconMapPin, IconUsersGroup, IconVideo } from '@tabler/icons-react';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { statusBlockClass } from '@/lib/appointment-status';
import {
    appointmentPaymentLabel, appointmentServiceName, blockRangeLabel, DAY_VIEW_HOUR_END, DAY_VIEW_HOUR_HEIGHT, DAY_VIEW_HOUR_START, overlapColumns,
} from './agenda-helpers';
import type { AgendaViewProps } from './use-agenda-calendar';

/** Línea de tiempo de un día. */
export function AgendaDayView({
    date, calendar, services, loading, onOpenSlot, onSelectAppointment, onSelectBlock, onOpenGroup,
}: AgendaViewProps & { date: Date }) {
    const vocab = useAgendaVocab();
    const dayKey = localDateKey(date);
    const appointments = calendar.appointmentsOn(dayKey);
    const groups = calendar.groupsOn(dayKey);
    const blocks = calendar.blocksOn(dayKey);
    const dayHours = Array.from({ length: DAY_VIEW_HOUR_END - DAY_VIEW_HOUR_START + 1 }, (_, i) => DAY_VIEW_HOUR_START + i);
    const nowMinutes = dayKey === calendar.todayKey ? calendar.tzMinutes(new Date()) : null;

    // Citas y sesiones que se topan van lado a lado.
    const toRange = (id: string, startsAt: string, minutes: number) => {
        const start = calendar.tzMinutes(startsAt);
        return { id, start, end: start + Math.max(minutes, 25) };
    };
    const columns = overlapColumns([
        ...groups.map(({ service, startsAt }) => toRange(`${service.id}-${startsAt}`, startsAt, service.durationMinutes)),
        ...appointments.map((appt) => toRange(appt.id, appt.startsAt, appt.durationMinutes)),
    ]);
    const columnStyle = (id: string) => {
        const { column, columns: total } = columns.get(id) ?? { column: 0, columns: 1 };
        return { left: `${(column / total) * 100}%`, width: `calc(${100 / total}% - ${column < total - 1 ? 4 : 0}px)` };
    };

    return (
        <div
            className="rounded-2xl border overflow-hidden agenda-panel-surface"
        >
            <div className="relative" style={{ height: dayHours.length * DAY_VIEW_HOUR_HEIGHT }}>
                {/* Hour grid */}
                {dayHours.map((h, i) => (
                    <div
                        key={h}
                        className={`absolute left-0 right-0 flex items-start ${i === 0 ? '' : 'border-t border-(--border)'}`}
                        style={{ top: i * DAY_VIEW_HOUR_HEIGHT, height: DAY_VIEW_HOUR_HEIGHT }}
                    >
                        <span
                            className="w-14 sm:w-16 shrink-0 text-2xs font-medium pt-1 pl-3 tabular-nums"
                        >
                            {String(h).padStart(2, '0')}:00
                        </span>
                        <button
                            type="button"
                            onClick={() => onOpenSlot(date, h)}
                            className="flex-1 h-full transition-colors hover:bg-(--accent-soft) focus-visible:bg-(--accent-soft)"
                            aria-label={`Agendar o bloquear a las ${h}:00`}
                        />
                    </div>
                ))}

                {/* Horarios bloqueados */}
                {!loading && blocks.map(({ slot, startMin, endMin }) => {
                    const visibleStart = Math.max(startMin, DAY_VIEW_HOUR_START * 60);
                    const visibleEnd = Math.min(endMin, (DAY_VIEW_HOUR_END + 1) * 60);
                    if (visibleEnd <= visibleStart) return null;
                    const top = ((visibleStart - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                    const height = Math.max(((visibleEnd - visibleStart) / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 22);
                    return (
                        <button
                            key={`block-${slot.id}`}
                            type="button"
                            onClick={() => onSelectBlock(slot)}
                            className="agenda-calendar-block absolute left-14 sm:left-16 right-2 z-10 overflow-hidden rounded-lg px-2.5 py-1.5 text-left"
                            style={{ top, height }}
                        >
                            <p className="flex items-center gap-1 truncate text-xs font-semibold">
                                <IconBan size={11} aria-hidden /> Bloqueado · {blockRangeLabel(startMin, endMin)}
                            </p>
                            {slot.reason && height > 36 ? <p className="truncate text-2xs opacity-80">{slot.reason}</p> : null}
                        </button>
                    );
                })}

                {/* Now line */}
                {nowMinutes !== null && nowMinutes >= DAY_VIEW_HOUR_START * 60 && nowMinutes <= DAY_VIEW_HOUR_END * 60 && (
                    <div
                        className="absolute left-14 sm:left-16 right-0 pointer-events-none z-10"
                        style={{ top: ((nowMinutes - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT }}
                        role="img"
                        aria-label="Hora actual"
                    >
                        <div className="flex items-center">
                            <div className="agenda-panel-now-dot -ml-1 h-2 w-2 shrink-0 rounded-full" />
                            <div className="agenda-panel-now-line h-px flex-1" />
                        </div>
                    </div>
                )}

                <div className="pointer-events-none absolute inset-y-0 left-14 right-2 z-20 sm:left-16">
                    {/* Group sessions */}
                    {!loading && groups.map(({ service: gs, startsAt }) => {
                        const startMin = calendar.tzMinutes(startsAt);
                        const top = ((startMin - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                        const height = Math.max((gs.durationMinutes / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 24);
                        if (top < -DAY_VIEW_HOUR_HEIGHT || top > dayHours.length * DAY_VIEW_HOUR_HEIGHT) return null;
                        return (
                            <button
                                key={`${gs.id}-${startsAt}`}
                                onClick={() => onOpenGroup({ service: gs, startsAt })}
                                className="pointer-events-auto absolute rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 overflow-hidden shadow-xs text-white bg-(--agenda-status-group)"
                                style={{ top, height, ...columnStyle(`${gs.id}-${startsAt}`) }}
                            >
                                <p className="text-xs font-semibold truncate flex items-center gap-1">
                                    <IconUsersGroup size={11} /> {calendar.timeLabel(startsAt)} · {gs.name}
                                </p>
                                {height > 36 && (
                                    <p className="text-2xs opacity-90 truncate">
                                        {calendar.groupBookings(gs.id, startsAt)} en línea · cupo {gs.capacity}
                                    </p>
                                )}
                            </button>
                        );
                    })}

                    {/* Appointments */}
                    {!loading && appointments.map((appt) => {
                        const startMin = calendar.tzMinutes(appt.startsAt);
                        const top = ((startMin - DAY_VIEW_HOUR_START * 60) / 60) * DAY_VIEW_HOUR_HEIGHT;
                        const height = Math.max((appt.durationMinutes / 60) * DAY_VIEW_HOUR_HEIGHT - 2, 24);
                        if (top < -DAY_VIEW_HOUR_HEIGHT || top > dayHours.length * DAY_VIEW_HOUR_HEIGHT) return null;
                        const svcName = appointmentServiceName(appt, services);
                        const payLabel = appointmentPaymentLabel(appt);
                        return (
                            <button
                                key={appt.id}
                                onClick={() => onSelectAppointment(appt)}
                                className={`pointer-events-auto absolute rounded-lg px-2.5 py-1.5 text-left transition-opacity hover:opacity-90 overflow-hidden flex flex-col justify-center shadow-xs ${statusBlockClass(appt.status)}`}
                                style={{ top, height, ...columnStyle(appt.id) }}
                            >
                                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                                    <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                        {appt.clientConfirmedAt && <IconCheck size={11} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                        <span className="shrink-0">{calendar.timeLabel(appt.startsAt)}</span>
                                        <span className="truncate">{' · '}{appt.clientName ?? `${vocab.client} sin nombre`}</span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 shrink-0">
                                        {appt.modality === 'online' ? (
                                            <IconVideo size={12} title="Online" aria-label="Online" className="opacity-90" />
                                        ) : appt.modality === 'presential' ? (
                                            <IconMapPin size={12} title="Presencial" aria-label="Presencial" className="opacity-90" />
                                        ) : null}
                                        {payLabel && (
                                            <span
                                                className={`rounded px-1.5 py-0.5 text-2xs font-semibold leading-none ${appt.paymentStatus === 'paid' ? 'bg-white/20' : 'bg-black/30'}`}
                                            >
                                                {payLabel}
                                            </span>
                                        )}
                                    </span>
                                </div>
                                {height > 36 && (svcName || appt.durationMinutes) && (
                                    <p className="text-2xs opacity-90 truncate leading-tight mt-0.5">
                                        {[svcName, appt.durationMinutes ? `${appt.durationMinutes} min` : null].filter(Boolean).join(' · ')}
                                    </p>
                                )}
                            </button>
                        );
                    })}
                </div>

            </div>

            {/* Empty state for day */}
            {!loading && appointments.length === 0 && (
                <div
                    className="text-center py-6 text-xs border-t agenda-panel-btn-muted"
                >
                    {services.every((s) => s.isActive === false) || services.length === 0
                        ? 'Todavía no pueden reservarte online. Crea un servicio y publica tu link.'
                        : 'Sin citas este día. Toca un horario para agendar o bloquearlo.'}
                </div>
            )}
        </div>
    );
}

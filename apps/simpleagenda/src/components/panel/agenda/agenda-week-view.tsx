import { localDateKey } from '@simple/utils';
import { IconBan, IconCheck, IconMapPin, IconPlus, IconVideo } from '@tabler/icons-react';
import { statusBlockClass } from '@/lib/appointment-status';
import { addDays, appointmentPaymentLabel, appointmentServiceName, blockRangeLabel } from './agenda-helpers';
import type { AgendaViewProps } from './use-agenda-calendar';

export function AgendaWeekView({
    weekStart, calendar, services, loading, onOpenSlot, onSelectAppointment, onSelectBlock, onOpenGroup,
}: AgendaViewProps & { weekStart: Date }) {
    const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

    return (
        <div className="agenda-panel-border rounded-2xl border overflow-hidden">
            {/* Day headers */}
            <div className="agenda-panel-surface grid grid-cols-7 border-b">
                {weekDays.map((day) => {
                    const key = localDateKey(day);
                    const isToday = key === calendar.todayKey;
                    return (
                        <div
                            key={key}
                            className="p-3 text-center cursor-pointer hover:bg-(--bg-subtle) transition-colors"
                            onClick={() => onOpenSlot(day)}
                        >
                            <p className="text-2xs uppercase tracking-widest font-medium">
                                {day.toLocaleDateString('es-CL', { weekday: 'short' })}
                            </p>
                            <div
                                className="agenda-calendar-today mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold"
                                aria-current={isToday ? 'date' : undefined}
                            >
                                {day.getDate()}
                            </div>
                        </div>
                    );
                })}
            </div>

            {!loading && weekDays.every((day) => calendar.appointmentsOn(localDateKey(day)).length === 0 && calendar.groupsOn(localDateKey(day)).length === 0) && (
                <p className="agenda-panel-muted border-b px-4 py-2.5 text-center text-xs border-(--border)">
                    No hay citas esta semana. Haz clic en un día para agendar o bloquear un horario.
                </p>
            )}

            {/* Day columns */}
            <div className="grid grid-cols-7 min-h-80">
                {weekDays.map((day) => {
                    const key = localDateKey(day);
                    const dayAppts = calendar.appointmentsOn(key);
                    const isToday = key === calendar.todayKey;
                    return (
                        <div
                            key={key}
                            className={`group border-r last:border-r-0 p-1.5 flex flex-col gap-1 cursor-pointer min-h-80 transition-colors hover:bg-(--bg-subtle) border-(--border) ${isToday ? 'bg-(--accent-soft)' : ''}`}
                            onClick={() => onOpenSlot(day)}
                        >
                            {!loading && calendar.blocksOn(key).map(({ slot, startMin, endMin }) => (
                                <button
                                    key={`block-${slot.id}`}
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onSelectBlock(slot); }}
                                    className="agenda-calendar-block w-full rounded-lg p-1.5 text-left text-xs"
                                >
                                    <p className="flex items-center gap-1 truncate font-semibold leading-tight"><IconBan size={10} aria-hidden /> {blockRangeLabel(startMin, endMin)}</p>
                                    <p className="truncate leading-tight opacity-80">{slot.reason ?? 'Bloqueado'}</p>
                                </button>
                            ))}
                            {!loading && calendar.groupsOn(key).map(({ service, startsAt }) => (
                                <button
                                    key={`g-${service.id}-${startsAt}`}
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); onOpenGroup({ service, startsAt }); }}
                                    className="w-full rounded-lg bg-(--agenda-status-group) p-1.5 text-left text-xs text-white transition-opacity hover:opacity-80"
                                >
                                    <p className="truncate font-semibold leading-tight">{calendar.timeLabel(startsAt)}</p>
                                    <p className="truncate leading-tight opacity-90">{service.name}</p>
                                    <p className="truncate leading-tight opacity-90">{calendar.groupBookings(service.id, startsAt)}/{service.capacity} en línea</p>
                                </button>
                            ))}
                            {!loading && dayAppts.map((appt) => {
                                const svcName = appointmentServiceName(appt, services);
                                const payLabel = appointmentPaymentLabel(appt);
                                return (
                                <button
                                    key={appt.id}
                                    onClick={(e) => { e.stopPropagation(); onSelectAppointment(appt); }}
                                    className={`w-full text-left p-2 rounded-lg text-xs transition-opacity hover:opacity-90 flex flex-col gap-0.5 ${statusBlockClass(appt.status)}`}
                                >
                                    <div className="flex items-center justify-between gap-1 text-2xs font-semibold leading-tight">
                                        <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                            {appt.clientConfirmedAt && <IconCheck size={11} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                            <span className="truncate">{calendar.timeLabel(appt.startsAt)}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1 shrink-0 opacity-90">
                                            {appt.modality === 'online' ? (
                                                <IconVideo size={11} title="Online" aria-label="Online" />
                                            ) : appt.modality === 'presential' ? (
                                                <IconMapPin size={11} title="Presencial" aria-label="Presencial" />
                                            ) : null}
                                        </span>
                                    </div>
                                    <p className="font-semibold leading-tight truncate text-[12px]">
                                        {appt.clientName ?? appt.client?.firstName ?? '—'}
                                    </p>
                                    {(svcName || payLabel) && (
                                        <div className="flex items-center justify-between gap-1 text-2xs leading-tight opacity-90">
                                            <span className="truncate">{svcName ?? ''}</span>
                                            {payLabel && (
                                                <span
                                                    className={`shrink-0 rounded px-1 py-0.5 text-2xs font-semibold ${appt.paymentStatus === 'paid' ? 'bg-white/20' : 'bg-black/30'}`}
                                                >
                                                    {payLabel}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </button>
                                );
                            })}
                            {/* Pista al pasar el mouse: solo en hoy o días futuros. */}
                            {key >= calendar.todayKey && (
                                <span
                                    aria-hidden
                                    className="agenda-panel-muted mt-auto flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium opacity-0 transition-opacity group-hover:opacity-100"
                                >
                                    <IconPlus size={12} /> Agendar
                                </span>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

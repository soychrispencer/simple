import { localDateKey } from '@simple/utils';
import { IconCheck, IconMapPin, IconUsersGroup, IconVideo } from '@tabler/icons-react';
import { statusBlockClass } from '@/lib/appointment-status';
import { appointmentPaymentLabel, appointmentServiceName, getMonthGridDays } from './agenda-helpers';
import type { AgendaViewProps } from './use-agenda-calendar';

const DAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function AgendaMonthView({
    month, calendar, services, loading, onOpenSlot, onSelectAppointment, onOpenGroup,
}: Omit<AgendaViewProps, 'onSelectBlock'> & { month: Date }) {
    return (
        <div className="agenda-panel-border rounded-2xl border overflow-hidden">
            <div className="agenda-panel-surface grid grid-cols-7 border-b">
                {DAY_HEADERS.map((d) => (
                    <div key={d} className="p-2 text-center text-2xs uppercase tracking-widest font-medium">{d}</div>
                ))}
            </div>
            <div className="grid grid-cols-7">
                {getMonthGridDays(month).map((day) => {
                    const key = localDateKey(day);
                    const isToday = key === calendar.todayKey;
                    const isCurrentMonth = day.getMonth() === month.getMonth();
                    const dayAppts = calendar.appointmentsOn(key);
                    const dayGroups = calendar.groupsOn(key);
                    const combined = [
                        ...dayGroups.map((g) => ({ kind: 'group' as const, data: g, sortKey: g.startsAt })),
                        ...dayAppts.map((a) => ({ kind: 'appt' as const, data: a, sortKey: a.startsAt })),
                    ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
                    return (
                        <div
                            key={key}
                            className={`border-r border-b last:border-r-0 p-1 sm:p-1.5 min-h-[72px] sm:min-h-[90px] cursor-pointer hover:bg-(--bg-subtle) active:bg-(--bg-subtle) transition-colors border-(--border) ${isToday ? 'bg-(--accent-soft)' : ''}`}
                            onClick={() => onOpenSlot(day)}
                        >
                            <div
                                className={`agenda-calendar-today mb-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${isCurrentMonth ? '' : 'opacity-40'} ${isToday ? '' : isCurrentMonth ? 'text-(--fg)' : 'text-(--fg-muted)'}`}
                                aria-current={isToday ? 'date' : undefined}
                            >
                                {day.getDate()}
                            </div>
                            {loading ? null : combined.slice(0, 3).map((item) => item.kind === 'group' ? (
                                <button
                                    key={`g-${item.data.service.id}-${item.data.startsAt}`}
                                    onClick={(e) => { e.stopPropagation(); onOpenGroup(item.data); }}
                                    className="w-full text-left px-1.5 py-0.5 rounded text-2xs font-medium truncate mb-0.5 transition-opacity hover:opacity-80 flex items-center gap-1 text-white bg-(--agenda-status-group)"
                                >
                                    <IconUsersGroup size={10} />
                                    {calendar.timeLabel(item.data.startsAt)} {item.data.service.name}
                                </button>
                            ) : (() => {
                                const appt = item.data;
                                const svcName = appointmentServiceName(appt, services);
                                const payLabel = appointmentPaymentLabel(appt);
                                const tooltip = [
                                    calendar.timeLabel(appt.startsAt),
                                    appt.clientName ?? appt.client?.firstName ?? '—',
                                    svcName,
                                    appt.modality === 'online' ? 'Online' : appt.modality === 'presential' ? 'Presencial' : null,
                                    payLabel,
                                ].filter(Boolean).join(' · ');
                                return (
                                <button
                                    key={appt.id}
                                    title={tooltip}
                                    onClick={(e) => { e.stopPropagation(); onSelectAppointment(appt); }}
                                    className={`w-full text-left px-1.5 py-0.5 rounded text-2xs font-medium mb-0.5 transition-opacity hover:opacity-90 flex items-center justify-between gap-1 ${statusBlockClass(appt.status)}`}
                                >
                                    <span className="inline-flex items-center gap-1 min-w-0 truncate">
                                        {appt.clientConfirmedAt && <IconCheck size={10} className="shrink-0" title="Confirmó asistencia" aria-label="Confirmó asistencia" />}
                                        <span className="shrink-0 font-semibold">{calendar.timeLabel(appt.startsAt)}</span>
                                        <span className="truncate">{appt.clientName ?? appt.client?.firstName ?? '—'}</span>
                                    </span>
                                    <span className="inline-flex items-center gap-0.5 shrink-0 opacity-90">
                                        {appt.modality === 'online' ? (
                                            <IconVideo size={10} aria-hidden />
                                        ) : appt.modality === 'presential' ? (
                                            <IconMapPin size={10} aria-hidden />
                                        ) : null}
                                        {payLabel && appt.paymentStatus !== 'paid' && (
                                            <span className="h-1.5 w-1.5 rounded-full bg-rating" aria-label={payLabel} />
                                        )}
                                    </span>
                                </button>
                                );
                            })())}
                            {!loading && combined.length > 3 && (
                                <p className="text-2xs pl-1">+{combined.length - 3} más</p>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

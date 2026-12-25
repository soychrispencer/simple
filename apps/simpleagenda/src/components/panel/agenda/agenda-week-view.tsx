import { localDateKey } from '@simple/utils';
import { IconBan, IconPlus } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { addDays, appointmentDetail, blockRangeLabel } from './agenda-helpers';
import { PanelWeekStrip } from '@simple/ui/panel';
import type { AgendaViewProps } from './use-agenda-calendar';

export function AgendaWeekView({
    weekStart, calendar, services, loading, onOpenDay, onOpenSlot, onSelectAppointment, onSelectBlock, onOpenGroup,
}: AgendaViewProps & { weekStart: Date }) {
    const vocab = useAgendaVocab();
    const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
    const isEmpty = weekDays.every((day) => calendar.appointmentsOn(localDateKey(day)).length === 0 && calendar.groupsOn(localDateKey(day)).length === 0);

    return (
        <section className="simple-card p-5" aria-label="Semana">
            <PanelWeekStrip weekStart={weekStart} selectedKey={calendar.todayKey} todayKey={calendar.todayKey} countOn={calendar.countOn} unit={['cita', 'citas']} onPick={onOpenDay} className="agenda-week" />

            {loading ? <div className="flex justify-center py-24"><SimpleLoading label="Cargando la semana" /></div> : (
                <>
                    {isEmpty ? <p className="mt-5 text-center text-(--fg-muted)">No hay citas esta semana. Toca un día para verlo o agendar.</p> : null}
                    <div className="agenda-week mt-3 min-h-96">
                        {weekDays.map((day) => {
                            const key = localDateKey(day);
                            const items = [
                                ...calendar.blocksOn(key).map((block) => ({ kind: 'block' as const, start: block.startMin, block })),
                                ...calendar.groupsOn(key).map((session) => ({ kind: 'group' as const, start: calendar.tzMinutes(session.startsAt), session })),
                                ...calendar.appointmentsOn(key).map((appt) => ({ kind: 'appointment' as const, start: calendar.tzMinutes(appt.startsAt), appt })),
                            ].sort((a, b) => a.start - b.start);
                            return (
                                <div key={key} className="flex min-w-0 flex-col gap-1.5">
                                    {items.map((item) => {
                                        if (item.kind === 'block') {
                                            const { slot, startMin, endMin } = item.block;
                                            return (
                                                <button key={`block-${slot.id}`} type="button" onClick={() => onSelectBlock(slot)} className="agenda-event agenda-event--block">
                                                    <span className="agenda-event__time"><IconBan size={14} aria-hidden /> {blockRangeLabel(startMin, endMin)}</span>
                                                    <span className="agenda-event__name">{slot.reason ?? 'Bloqueado'}</span>
                                                </button>
                                            );
                                        }
                                        if (item.kind === 'group') {
                                            const { service, startsAt } = item.session;
                                            return (
                                                <button key={`${service.id}-${startsAt}`} type="button" onClick={() => onOpenGroup(item.session)} className="agenda-event agenda-event--group">
                                                    <span className="agenda-event__time">{calendar.timeLabel(startsAt)}</span>
                                                    <span className="agenda-event__name">{service.name}</span>
                                                    <span className="agenda-event__detail">{calendar.groupBookings(service.id, startsAt)} de {service.capacity} cupos</span>
                                                </button>
                                            );
                                        }
                                        const { appt } = item;
                                        return (
                                            <button key={appt.id} type="button" onClick={() => onSelectAppointment(appt)} className="agenda-event" data-status={appt.status}>
                                                <span className="agenda-event__time">{calendar.timeLabel(appt.startsAt)}</span>
                                                <span className="agenda-event__name">{appt.clientName ?? appt.client?.firstName ?? `${vocab.client} sin nombre`}</span>
                                                <span className="agenda-event__detail">{appointmentDetail(appt, services)}</span>
                                            </button>
                                        );
                                    })}
                                    {key >= calendar.todayKey ? (
                                        <button type="button" onClick={() => onOpenSlot(day)} className="agenda-event__add" aria-label={`Agendar o bloquear el ${day.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric' })}`}>
                                            <IconPlus size={18} aria-hidden />
                                        </button>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </>
            )}
        </section>
    );
}

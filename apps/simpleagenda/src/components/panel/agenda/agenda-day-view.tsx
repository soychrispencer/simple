import { localDateKey } from '@simple/utils';
import { IconBan, IconBrandWhatsapp, IconCheck, IconUsersGroup, IconVideo } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { buildWhatsAppClickUrl, resolveClientWhatsAppPhone } from '@/lib/whatsapp-click';
import { appointmentDetail, dayTimeline, getWeekStart, minutesLabel, overlapColumns } from './agenda-helpers';
import { PanelWeekStrip } from '@simple/ui/panel';
import type { AgendaViewProps } from './use-agenda-calendar';

/** Alto de una hora en rem, igual al de .agenda-timeline__hour. */
const HOUR_HEIGHT = 5;
/** Un bloqueo más largo que esto va de fondo; uno corto se pone al lado de las citas que topa. */
const LONG_BLOCK_MINUTES = 6 * 60;

type AgendaDayViewProps = AgendaViewProps & {
    date: Date;
    waitlistCount: number;
    onOfferFreeTime: (date: Date, startMinutes: number) => void;
};

/** Línea de tiempo de un día. */
export function AgendaDayView({
    date, calendar, services, loading, waitlistCount, onOpenDay, onOpenSlot, onSelectAppointment, onSelectBlock, onOpenGroup, onAttended, onOfferFreeTime,
}: AgendaDayViewProps) {
    const vocab = useAgendaVocab();
    const dayKey = localDateKey(date);
    const isPast = dayKey < calendar.todayKey;
    const nowMinutes = dayKey === calendar.todayKey ? calendar.tzMinutes(new Date()) : null;

    const items = loading ? [] : [
        ...calendar.appointmentsOn(dayKey).map((appt) => {
            const start = calendar.tzMinutes(appt.startsAt);
            return { kind: 'appointment' as const, id: appt.id, start, end: start + Math.max(appt.durationMinutes, 25), busy: appt.status !== 'cancelled', appt };
        }),
        ...calendar.groupsOn(dayKey).map((session) => {
            const start = calendar.tzMinutes(session.startsAt);
            return { kind: 'group' as const, id: `${session.service.id}-${session.startsAt}`, start, end: start + Math.max(session.service.durationMinutes, 25), busy: true, session };
        }),
        ...calendar.blocksOn(dayKey).map(({ slot, startMin, endMin }) => ({ kind: 'block' as const, id: slot.id, start: startMin, end: endMin, busy: true, slot })),
    ];
    const isLongBlock = (item: (typeof items)[number]) => item.kind === 'block' && item.end - item.start > LONG_BLOCK_MINUTES;
    // Lo que se topa va lado a lado.
    const columns = overlapColumns(items.filter((item) => !isLongBlock(item)));
    // Solo se ofrece la primera hora libre: más de una repetiría el mismo aviso.
    const freeTime = waitlistCount > 0 && !isPast ? dayTimeline(items, nowMinutes ?? 0).find((item) => !item.busy && 'kind' in item && item.kind === 'free') : undefined;

    // De 8 a 20, y más si hay citas antes o después.
    const timed = items.filter((item) => !isLongBlock(item));
    const firstHour = Math.floor(Math.min(8 * 60, ...timed.map((item) => item.start), nowMinutes ?? 8 * 60) / 60);
    const lastHour = Math.min(24, Math.ceil(Math.max(20 * 60, ...timed.map((item) => item.end), nowMinutes ?? 0) / 60));
    const hours = Array.from({ length: lastHour - firstHour }, (_, index) => firstHour + index);

    const position = (item: { id: string; start: number; end: number }) => {
        const start = Math.max(item.start, firstHour * 60);
        const { column, columns: total } = columns.get(item.id) ?? { column: 0, columns: 1 };
        return {
            top: `calc(${((start - firstHour * 60) / 60) * HOUR_HEIGHT}rem + 2px)`,
            height: `calc(${((Math.min(item.end, lastHour * 60) - start) / 60) * HOUR_HEIGHT}rem - 4px)`,
            left: `${(column / total) * 100}%`,
            width: `calc(${100 / total}% - ${column < total - 1 ? 6 : 0}px)`,
        };
    };
    const isShort = (item: { start: number; end: number }) => item.end - item.start < 45 || undefined;

    return (
        <section className="simple-card p-5" aria-label="Horario del día">
            <PanelWeekStrip weekStart={getWeekStart(date)} selectedKey={dayKey} todayKey={calendar.todayKey} countOn={calendar.countOn} unit={['cita', 'citas']} onPick={onOpenDay} className="mb-6" />

            {loading ? <div className="flex justify-center py-24"><SimpleLoading label="Cargando el día" /></div> : (
                <div className="agenda-timeline">
                    {hours.map((hour) => (
                        <div key={hour} className="agenda-timeline__hour">
                            <span>{String(hour).padStart(2, '0')}:00</span>
                            <button type="button" onClick={() => onOpenSlot(date, hour)} aria-label={`Agendar o bloquear a las ${hour}:00`} />
                        </div>
                    ))}

                    <div className="agenda-timeline__items">
                        {nowMinutes !== null ? (
                            <div className="agenda-timeline__now" style={{ top: `${((nowMinutes - firstHour * 60) / 60) * HOUR_HEIGHT}rem` }} role="img" aria-label="Hora actual" />
                        ) : null}

                        {freeTime ? (
                            <button type="button" className="agenda-slot agenda-slot--free" style={position(freeTime)} onClick={() => onOfferFreeTime(date, freeTime.start)}>
                                Hora libre, ofrécela a tu lista de espera
                            </button>
                        ) : null}

                        {items.map((item) => {
                            if (item.kind === 'block') {
                                return (
                                    <button key={item.id} type="button" className="agenda-slot agenda-slot--block" data-short={isShort(item)} data-long={isLongBlock(item) || undefined} style={position(item)} onClick={() => onSelectBlock(item.slot)}>
                                        <span className="agenda-slot__main">
                                            <span className="agenda-slot__title"><IconBan size={16} aria-hidden /> {item.slot.reason || 'Bloqueado'}</span>
                                            <span className="agenda-slot__detail">{minutesLabel(item.start)} a {minutesLabel(Math.min(item.end, 24 * 60 - 1))}</span>
                                        </span>
                                    </button>
                                );
                            }
                            if (item.kind === 'group') {
                                const { service, startsAt } = item.session;
                                return (
                                    <button key={item.id} type="button" className="agenda-slot agenda-slot--group" data-short={isShort(item)} style={position(item)} onClick={() => onOpenGroup(item.session)}>
                                        <span className="agenda-slot__main">
                                            <span className="agenda-slot__title"><IconUsersGroup size={16} aria-hidden /> {service.name}</span>
                                            <span className="agenda-slot__detail">{minutesLabel(item.start)} a {minutesLabel(item.end)}, {calendar.groupBookings(service.id, startsAt)} de {service.capacity} cupos</span>
                                        </span>
                                    </button>
                                );
                            }
                            const { appt } = item;
                            const open = appt.status === 'pending' || appt.status === 'confirmed';
                            const current = open && nowMinutes !== null && item.start <= nowMinutes && item.end > nowMinutes;
                            const name = appt.clientName ?? `${vocab.client} sin nombre`;
                            const phone = open ? resolveClientWhatsAppPhone(appt.clientPhone, null) : null;
                            return (
                                <div key={item.id} className="agenda-slot" data-status={appt.status} data-current={current || undefined} data-short={isShort(item)} style={position(item)}>
                                    <button type="button" className="agenda-slot__main" onClick={() => onSelectAppointment(appt)}>
                                        <span className="agenda-slot__title">
                                            <span className="truncate">{name}</span>
                                            {appt.status === 'completed' || appt.clientConfirmedAt ? <IconCheck size={16} className="shrink-0" aria-label={appt.status === 'completed' ? 'Asistió' : 'Confirmó asistencia'} /> : null}
                                            {appt.modality === 'online' ? <IconVideo size={16} className="shrink-0" aria-label="Online" /> : null}
                                        </span>
                                        <span className="agenda-slot__detail">{minutesLabel(item.start)} a {minutesLabel(item.start + appt.durationMinutes)}, {appointmentDetail(appt, services)}</span>
                                    </button>
                                    <span className="agenda-slot__actions">
                                        {phone ? (
                                            <a href={buildWhatsAppClickUrl(phone, `Hola ${name.split(' ')[0]}, te escribo por tu cita de las ${minutesLabel(item.start)}.`)} target="_blank" rel="noopener noreferrer" className="simple-chip" aria-label={`Escribir a ${name} por WhatsApp`} title="Escribir por WhatsApp">
                                                <IconBrandWhatsapp size={18} aria-hidden /> Escribir
                                            </a>
                                        ) : null}
                                        {current ? <button type="button" className="agenda-slot__done" onClick={() => onAttended(appt)}>Asistió</button> : null}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {!loading && items.length === 0 ? (
                <p className="mt-4 text-center text-(--fg-muted)">
                    {services.every((service) => service.isActive === false)
                        ? 'Todavía no pueden reservarte online. Crea un servicio y publica tu enlace.'
                        : isPast ? 'Este día quedó sin citas.' : 'Sin citas este día. Toca una hora para agendar o bloquearla.'}
                </p>
            ) : null}
        </section>
    );
}

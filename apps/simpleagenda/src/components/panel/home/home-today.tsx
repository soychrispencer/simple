import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconBrandWhatsapp, IconCash, IconCheck, IconVideo } from '@tabler/icons-react';
import { appointmentDetail, isUnpaidAppointment } from '@/components/panel/agenda/agenda-helpers';
import type { AgendaAppointment, AgendaService } from '@/lib/agenda-api';
import { buildWhatsAppClickUrl, resolveClientWhatsAppPhone } from '@/lib/whatsapp-click';

const minutesUntil = (iso: string, now: number) => Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));

function durationText(minutes: number): string {
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

type RowProps = {
    appt: AgendaAppointment;
    services: AgendaService[];
    /** Hora, o día y hora cuando no es hoy. */
    when: ReactNode;
    /** Lo mismo en palabras, para el mensaje de WhatsApp. */
    whenText?: string;
    past?: boolean;
    clientLabel: string;
    onAttended?: (appt: AgendaAppointment) => void;
};

/** La cita en curso o la que sigue: el bloque de color de Inicio. */
export function HomeNowCard({ appt, services, now, when, onAttended }: { appt: AgendaAppointment; services: AgendaService[]; now: number; when: string; onAttended: () => void }) {
    const started = new Date(appt.startsAt).getTime() <= now;
    return (
        <section className="simple-card simple-card--signal p-6" aria-label={started ? 'Cita en curso' : 'Próxima cita'}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <p className="font-semibold">{started ? 'Ahora' : 'Sigue'}, {when}</p>
                <p>{started ? `Quedan ${durationText(minutesUntil(appt.endsAt, now))}` : `En ${durationText(minutesUntil(appt.startsAt, now))}`}</p>
            </div>
            <Link href={`/panel/agenda?appt=${appt.id}`} className="mt-5 block">
                <h2 className="type-section-title truncate">{appt.clientName || 'Cita'}</h2>
                <p className="mt-1 truncate text-sm">{appointmentDetail(appt, services)}</p>
            </Link>
            <div className="mt-6">
                {appt.modality === 'online' && appt.meetingUrl ? (
                    <a href={appt.meetingUrl} target="_blank" rel="noopener noreferrer" className="simple-card__button">
                        <IconVideo size={20} aria-hidden /> Entrar a la videollamada
                    </a>
                ) : (
                    <button type="button" onClick={onAttended} className="simple-card__button">
                        <IconCheck size={20} aria-hidden /> Asistió
                    </button>
                )}
            </div>
        </section>
    );
}

/** Una cita en la lista del día, con un solo botón a la derecha según lo que toque hacer. */
export function HomeAppointmentRow({ appt, services, when, whenText, past = false, clientLabel, onAttended }: RowProps) {
    const name = appt.clientName || 'Cita';
    const open = appt.status === 'pending' || appt.status === 'confirmed';
    const phone = resolveClientWhatsAppPhone(appt.clientPhone, null);

    return (
        <li className="simple-row">
            <Link href={`/panel/agenda?appt=${appt.id}`} className="simple-row__main">
                <span className="simple-row__lead">{when}</span>
                <span className="min-w-0 flex-1">
                    <span className="simple-row__title">{name}</span>
                    <span className="simple-row__detail">{appointmentDetail(appt, services)}</span>
                </span>
            </Link>
            {past && open && onAttended ? (
                <button type="button" className="simple-round simple-round--muted" aria-label={`${name}: asistió`} title="Asistió" onClick={() => onAttended(appt)}>
                    <IconCheck size={20} aria-hidden />
                </button>
            ) : appt.status === 'completed' && isUnpaidAppointment(appt) ? (
                <Link href={`/panel/agenda?appt=${appt.id}`} className="simple-round simple-round--muted" aria-label={`Cobrar a ${name}`} title="Cobrar">
                    <IconCash size={20} aria-hidden />
                </Link>
            ) : !past && phone ? (
                <a
                    href={buildWhatsAppClickUrl(phone, `Hola ${name.split(' ')[0]}, te escribo por tu cita ${whenText ? `del ${whenText}` : `de las ${when}`}.`)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="simple-round simple-round--muted"
                    aria-label={`Escribir a ${name}, ${clientLabel}, por WhatsApp`}
                    title="Escribir por WhatsApp"
                >
                    <IconBrandWhatsapp size={20} aria-hidden />
                </a>
            ) : null}
        </li>
    );
}

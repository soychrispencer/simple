import Link from 'next/link';
import { IconChevronRight } from '@tabler/icons-react';
import { formatClp, localDateKey } from '@simple/utils';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import type { AgendaAppointment, AgendaService } from '@/lib/agenda-api';
import { addDays, appointmentServiceName, isUnpaidAppointment } from './agenda-helpers';
import type { AgendaCalendar } from './use-agenda-calendar';

type AgendaDayAsideProps = {
    appointments: AgendaAppointment[];
    weekStart: Date;
    selectedKey: string;
    calendar: AgendaCalendar;
    services: AgendaService[];
    waitlistCount: number;
    /** Los ingresos son parte de Pro. */
    showIncome: boolean;
    onSelectAppointment: (appt: AgendaAppointment) => void;
    onOpenWaitlist: () => void;
    onShowUnconfirmed: () => void;
};

function untilLabel(minutes: number): string {
    if (minutes < 60) return `en ${minutes} min`;
    return `en ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

/** Al lado del día: quién viene después, lo ganado en la semana y lo que falta resolver. */
export function AgendaDayAside({
    appointments, weekStart, selectedKey, calendar, services, waitlistCount, showIncome, onSelectAppointment, onOpenWaitlist, onShowUnconfirmed,
}: AgendaDayAsideProps) {
    const vocab = useAgendaVocab();
    const now = Date.now();
    const open = (appt: AgendaAppointment) => appt.status === 'pending' || appt.status === 'confirmed';
    const next = appointments
        .filter((appt) => open(appt) && new Date(appt.startsAt).getTime() > now && calendar.tzDateKey(appt.startsAt) === calendar.todayKey)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
    const nextNote = next?.internalNotes || next?.clientNotes;

    const days = Array.from({ length: 7 }, (_, index) => {
        const date = addDays(weekStart, index);
        const key = localDateKey(date);
        const total = appointments
            .filter((appt) => appt.paymentStatus === 'paid' && appt.status !== 'cancelled' && calendar.tzDateKey(appt.startsAt) === key)
            .reduce((sum, appt) => sum + Number(appt.price ?? 0), 0);
        return { key, total, label: date.toLocaleDateString('es-CL', { weekday: 'narrow' }) };
    });
    const earned = days.reduce((sum, day) => sum + day.total, 0);
    const best = Math.max(...days.map((day) => day.total), 1);

    const unpaid = appointments.filter((appt) => appt.status !== 'cancelled' && appt.status !== 'no_show' && new Date(appt.endsAt).getTime() <= now && isUnpaidAppointment(appt));
    const unpaidTotal = unpaid.reduce((sum, appt) => sum + Number(appt.price ?? 0) - (appt.paymentStatus === 'partial' ? Number(appt.depositAmount ?? 0) : 0), 0);
    const unconfirmed = appointments.filter((appt) => appt.status === 'pending' && new Date(appt.startsAt).getTime() > now).length;
    const count = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;
    const nothingPending = unpaid.length === 0 && waitlistCount === 0 && unconfirmed === 0;

    return (
        <aside className="grid content-start gap-4 lg:grid-cols-2 xl:grid-cols-1" aria-label="Resumen">
            {next ? (
                <button type="button" onClick={() => onSelectAppointment(next)} className="simple-card simple-card--ink p-6 text-left">
                    <span className="flex justify-between gap-3 text-sm"><span>Después</span><span className="opacity-72">{untilLabel(Math.max(1, Math.round((new Date(next.startsAt).getTime() - now) / 60_000)))}</span></span>
                    <span className="type-section-title mt-4 block truncate">{next.clientName ?? `${vocab.client} sin nombre`}</span>
                    <span className="mt-1 block truncate opacity-72">{calendar.timeLabel(next.startsAt)}, {appointmentServiceName(next, services) ?? 'Cita'}</span>
                    {nextNote ? <span className="mt-4 line-clamp-3 text-sm">{nextNote}</span> : null}
                </button>
            ) : null}

            {showIncome ? (
                <section className="simple-card p-6" aria-labelledby="agenda-week-income">
                    <h2 id="agenda-week-income" className="text-sm text-(--fg-muted)">Ganado en la semana</h2>
                    <p className="type-section-title mt-1 tabular-nums">{formatClp(earned)}</p>
                    <svg viewBox="0 0 280 104" className="agenda-week-chart mt-5 w-full" role="img" aria-label={days.map((day) => `${day.label}: ${formatClp(day.total)}`).join(', ')}>
                        {days.map((day, index) => {
                            const height = Math.max(6, Math.round((day.total / best) * 76));
                            return (
                                <g key={day.key} data-current={day.key === selectedKey || undefined}>
                                    <rect x={index * 40 + 6} y={80 - height} width="28" height={height} rx={Math.min(10, height / 2)} />
                                    <text x={index * 40 + 20} y="100" textAnchor="middle">{day.label}</text>
                                </g>
                            );
                        })}
                    </svg>
                </section>
            ) : null}

            <section className="simple-card px-6 pb-3 pt-6" aria-labelledby="agenda-pending">
                <h2 id="agenda-pending" className="text-xl font-semibold tracking-tight">Por resolver</h2>
                {nothingPending ? <p className="mb-3 mt-2 text-(--fg-muted)">Estás al día esta semana.</p> : (
                    <ul className="mt-1">
                        {unpaid.length > 0 ? (
                            <li className="simple-row">
                                <Link href="/panel/cobros" className="simple-row__main">
                                    <span className="min-w-0 flex-1">{count(unpaid.length, 'cita sin cobrar', 'citas sin cobrar')}</span>
                                    <span className="font-semibold tabular-nums">{formatClp(unpaidTotal)}</span>
                                </Link>
                            </li>
                        ) : null}
                        {waitlistCount > 0 ? (
                            <li className="simple-row">
                                <button type="button" onClick={onOpenWaitlist} className="simple-row__main">
                                    <span className="min-w-0 flex-1">{count(waitlistCount, 'persona en espera', 'personas en espera')}</span>
                                    <IconChevronRight size={20} aria-hidden />
                                </button>
                            </li>
                        ) : null}
                        {unconfirmed > 0 ? (
                            <li className="simple-row">
                                <button type="button" onClick={onShowUnconfirmed} className="simple-row__main">
                                    <span className="min-w-0 flex-1">{count(unconfirmed, 'cita sin confirmar', 'citas sin confirmar')}</span>
                                    <IconChevronRight size={20} aria-hidden />
                                </button>
                            </li>
                        ) : null}
                    </ul>
                )}
            </section>
        </aside>
    );
}

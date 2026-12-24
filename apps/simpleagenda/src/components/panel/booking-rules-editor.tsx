'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
    IconAlertTriangle,
    IconBolt,
    IconCalendarClock,
    IconCheck,
    IconChevronDown,
    IconRepeat,
    IconUserCheck,
} from '@tabler/icons-react';
import { PanelSwitch } from '@simple/ui/panel';

/** Reglas de reserva de SimpleAgenda: resumen en palabras simples y una pregunta por regla. */

type Option = { value: number; label: string };

const NOTICE_OPTIONS: Option[] = [
    { value: 0, label: 'Sin mínimo' },
    { value: 2, label: '2 horas' },
    { value: 12, label: '12 horas' },
    { value: 24, label: '1 día' },
    { value: 48, label: '2 días' },
];

const WINDOW_OPTIONS: Option[] = [
    { value: 7, label: '1 semana' },
    { value: 15, label: '15 días' },
    { value: 30, label: '1 mes' },
    { value: 60, label: '2 meses' },
    { value: 90, label: '3 meses' },
];

const CANCEL_OPTIONS: Option[] = [
    { value: 0, label: 'Hasta el último momento' },
    { value: 12, label: '12 horas antes' },
    { value: 24, label: '1 día antes' },
    { value: 48, label: '2 días antes' },
];

function earliestLabel(noticeHours: number): string {
    if (noticeHours <= 0) return 'Desde ahora mismo';
    const now = new Date();
    const earliest = new Date(now.getTime() + noticeHours * 3_600_000);
    const days = Math.round((new Date(earliest).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
    const time = earliest.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false });
    const day = days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : earliest.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric' });
    return `${day.charAt(0).toUpperCase()}${day.slice(1)} desde las ${time}`;
}

function latestLabel(windowDays: number): string {
    const latest = new Date();
    latest.setDate(latest.getDate() + Math.max(1, windowDays));
    return latest.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', ...(latest.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

function hoursLabel(hours: number): string {
    if (hours <= 0) return 'Hasta el último momento';
    if (hours % 24 === 0) return hours === 24 ? 'Hasta 1 día antes' : `Hasta ${hours / 24} días antes`;
    return `Hasta ${hours} h antes`;
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors ${
                active
                    ? 'border-accent-border bg-accent-soft text-accent-ink'
                    : 'border-(--border) bg-(--surface) text-fg-secondary hover:border-(--border-strong) hover:text-fg'
            }`}
        >
            {active ? <IconCheck size={15} stroke={2.6} className="text-(--signal,var(--accent))" /> : null}
            {children}
        </button>
    );
}

/** Opciones frecuentes + «Otro», que abre una casilla solo cuando hace falta. */
function ChipQuestion({
    title,
    hint,
    options,
    value,
    onChange,
    unit,
    min,
    max,
}: {
    title: string;
    hint: string;
    options: Option[];
    value: number;
    onChange: (value: number) => void;
    unit: string;
    min: number;
    max: number;
}) {
    const isPreset = options.some((option) => option.value === value);
    const [customOpen, setCustomOpen] = useState(false);
    const [draft, setDraft] = useState<string | null>(null);
    const showCustom = customOpen || !isPreset;

    return (
        <div className="space-y-3">
            <div>
                <p className="text-sm font-semibold text-fg">{title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{hint}</p>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={title}>
                {options.map((option) => (
                    <Chip
                        key={option.value}
                        active={!showCustom && value === option.value}
                        onClick={() => { setCustomOpen(false); setDraft(null); onChange(option.value); }}
                    >
                        {option.label}
                    </Chip>
                ))}
                <Chip active={showCustom} onClick={() => setCustomOpen(true)}>Otro</Chip>
            </div>
            {showCustom ? (
                <label className="flex items-center gap-2 text-sm text-fg-secondary">
                    <input
                        type="number"
                        inputMode="numeric"
                        min={min}
                        max={max}
                        value={draft ?? String(value)}
                        onChange={(event) => {
                            setDraft(event.target.value);
                            const next = Math.round(Number(event.target.value));
                            if (event.target.value !== '' && next >= min && next <= max) onChange(next);
                        }}
                        onBlur={() => setDraft(null)}
                        className="field-input w-24"
                        aria-label={`${title} (${unit})`}
                    />
                    {unit}
                </label>
            ) : null}
        </div>
    );
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
    return (
        <section className="space-y-5 rounded-2xl border border-(--border) bg-(--surface) p-4 sm:p-5">
            {title ? <h2 className="text-base font-semibold text-fg">{title}</h2> : null}
            {children}
        </section>
    );
}

/** Fila plegable para lo que se toca poco: muestra lo configurado sin tener que abrirla. */
export function RuleDisclosure({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <div className="space-y-3">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((current) => !current)}
                className="flex w-full items-center gap-3 rounded-2xl border border-(--border) bg-(--surface) p-4 text-left transition-colors hover:border-(--border-strong) sm:px-5"
            >
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg">{title}</span>
                    <span className="mt-0.5 block truncate text-xs text-fg-muted">{summary}</span>
                </span>
                <IconChevronDown size={18} className={`shrink-0 text-fg-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open ? children : null}
        </div>
    );
}

export function BookingRulesEditor({
    minNoticeHours,
    bookingWindowDays,
    cancellationHours,
    automatic,
    allowsRecurrentBooking,
    agendaClosed,
    clientLabel,
    clientsLabel,
    onMinNoticeHoursChange,
    onBookingWindowDaysChange,
    onCancellationHoursChange,
    onAutomaticChange,
    onAllowsRecurrentBookingChange,
}: {
    minNoticeHours: number;
    bookingWindowDays: number;
    cancellationHours: number;
    automatic: boolean;
    allowsRecurrentBooking: boolean;
    agendaClosed: boolean;
    clientLabel: string;
    clientsLabel: string;
    onMinNoticeHoursChange: (value: number) => void;
    onBookingWindowDaysChange: (value: number) => void;
    onCancellationHoursChange: (value: number) => void;
    onAutomaticChange: (value: boolean) => void;
    onAllowsRecurrentBookingChange: (value: boolean) => void;
}) {
    const nothingBookable = minNoticeHours >= bookingWindowDays * 24;
    const summary = [
        { label: 'Primera hora que pueden tomar', value: earliestLabel(minNoticeHours) },
        { label: 'Última fecha disponible', value: latestLabel(bookingWindowDays) },
        { label: 'Cancelan o cambian', value: hoursLabel(cancellationHours) },
        { label: 'La cita queda', value: automatic ? 'Confirmada al instante' : 'Esperando tu aprobación' },
    ];

    return (
        <div className="space-y-4">
            <section className="overflow-hidden rounded-2xl border border-accent-border bg-accent-soft" aria-live="polite">
                <div className="flex items-center gap-2 px-4 pt-4 sm:px-5">
                    <IconCalendarClock size={18} className="shrink-0 text-accent-ink" />
                    <h2 className="text-sm font-semibold text-fg">Así puede reservar un {clientLabel} que entra ahora</h2>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
                    {summary.map((item) => (
                        <div key={item.label} className="min-w-0">
                            <dt className="text-xs text-fg-muted">{item.label}</dt>
                            <dd className="mt-0.5 text-sm font-semibold leading-snug text-fg sm:text-base">{item.value}</dd>
                        </div>
                    ))}
                </dl>
                <p className="border-t border-accent-border px-4 py-2 text-xs text-fg-muted sm:px-5">
                    Siempre dentro de tus horarios de atención.
                </p>
            </section>

            {agendaClosed ? (
                <p className="flex items-start gap-2 rounded-2xl border border-(--border) bg-(--surface) p-4 text-sm text-fg-secondary">
                    <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
                    <span>
                        Tu agenda está cerrada: por ahora nadie puede reservar.{' '}
                        <Link href="/panel/disponibilidad" className="font-semibold underline">Abrirla en Disponibilidad</Link>
                    </span>
                </p>
            ) : nothingBookable ? (
                <p role="alert" className="flex items-start gap-2 rounded-2xl border border-(--border) bg-(--surface) p-4 text-sm text-fg-secondary">
                    <IconAlertTriangle size={18} className="mt-0.5 shrink-0" />
                    Con esta anticipación mínima nadie alcanza a reservar. Baja la anticipación o permite reservar más adelante.
                </p>
            ) : null}

            <Card title="¿Cuándo pueden reservar?">
                <ChipQuestion
                    title="¿Con cuánta anticipación, como mínimo?"
                    hint="Evita que te tomen una hora a último momento. Lo que agendas tú desde el panel no tiene este límite."
                    options={NOTICE_OPTIONS}
                    value={minNoticeHours}
                    onChange={onMinNoticeHoursChange}
                    unit="horas"
                    min={0}
                    max={168}
                />
                <div className="border-t border-(--border)" />
                <ChipQuestion
                    title="¿Hasta cuánto tiempo hacia adelante?"
                    hint="Así no te llenan la agenda con meses de anticipación."
                    options={WINDOW_OPTIONS}
                    value={bookingWindowDays}
                    onChange={onBookingWindowDaysChange}
                    unit="días"
                    min={1}
                    max={365}
                />
            </Card>

            <Card title="¿Qué pasa cuando reservan?">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Confirmación de citas">
                    {[
                        { value: true, icon: <IconBolt size={18} />, title: 'Se confirma sola', text: 'Si la hora está libre, queda tomada. No tienes que hacer nada.' },
                        { value: false, icon: <IconUserCheck size={18} />, title: 'La apruebo yo', text: 'Queda pendiente hasta que la aceptes o la rechaces en el panel.' },
                    ].map((option) => (
                        <button
                            key={option.title}
                            type="button"
                            role="radio"
                            aria-checked={automatic === option.value}
                            onClick={() => onAutomaticChange(option.value)}
                            className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-colors ${
                                automatic === option.value
                                    ? 'border-accent-border bg-accent-soft'
                                    : 'border-(--border) hover:border-(--border-strong)'
                            }`}
                        >
                            <span className="mt-0.5 shrink-0 text-accent-ink">{option.icon}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-fg">{option.title}</span>
                                <span className="mt-1 block text-xs leading-relaxed text-fg-muted">{option.text}</span>
                            </span>
                            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${automatic === option.value ? 'border-accent-border bg-accent-soft text-accent-ink' : 'border-(--border-strong)'}`}>
                                {automatic === option.value ? <IconCheck size={13} stroke={3} /> : null}
                            </span>
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-3 border-t border-(--border) pt-4">
                    <IconRepeat size={18} className="shrink-0 text-fg-muted" />
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-fg">Varias sesiones de una vez</p>
                        <p className="mt-0.5 text-xs text-fg-muted">Tus {clientsLabel} pueden repetir la hora las semanas siguientes.</p>
                    </div>
                    <PanelSwitch checked={allowsRecurrentBooking} onChange={onAllowsRecurrentBookingChange} ariaLabel="Permitir varias sesiones de una vez" />
                </div>
            </Card>

            <Card title="Cambios y cancelaciones">
                <ChipQuestion
                    title="¿Hasta cuándo pueden cancelar o cambiar la hora?"
                    hint="Lo hacen solos desde el enlace de su correo. Pasado ese plazo tienen que escribirte."
                    options={CANCEL_OPTIONS}
                    value={cancellationHours}
                    onChange={onCancellationHoursChange}
                    unit="horas antes"
                    min={0}
                    max={168}
                />
            </Card>
        </div>
    );
}

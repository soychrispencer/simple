'use client';

import { useMemo, useState } from 'react';
import { IconBrandWhatsapp, IconCalendarPlus, IconCheck, IconLoader2, IconPlus, IconTrash } from '@tabler/icons-react';
import {
    createWaitlistEntry,
    deleteWaitlistEntry,
    updateWaitlistEntry,
    type AgendaClient,
    type AgendaService,
    type WaitlistEntry,
    type WaitlistPreferredTime,
} from '@/lib/agenda-api';
import { buildWhatsAppClickUrl, resolveClientWhatsAppPhone } from '@/lib/whatsapp-click';
import { AgendaScrollModal } from '@/components/panel/agenda-scroll-modal';
import { usePanelUndo } from '@simple/ui/panel';
import type { AgendaVocab } from '@/lib/vocabulary';

/** Lunes primero, como en el calendario. 0 = domingo. */
const WEEK_DAYS: { value: number; short: string; long: string }[] = [
    { value: 1, short: 'L', long: 'lunes' },
    { value: 2, short: 'M', long: 'martes' },
    { value: 3, short: 'X', long: 'miércoles' },
    { value: 4, short: 'J', long: 'jueves' },
    { value: 5, short: 'V', long: 'viernes' },
    { value: 6, short: 'S', long: 'sábado' },
    { value: 0, short: 'D', long: 'domingo' },
];

const TIME_LABELS: Record<WaitlistPreferredTime, string> = {
    any: 'Cualquier hora',
    morning: 'Mañana',
    afternoon: 'Tarde',
    evening: 'Noche',
};

/** Hora del día (0–23) en que empieza cada franja preferida. */
function matchesPreferredTime(time: WaitlistPreferredTime, hour: number): boolean {
    if (time === 'morning') return hour < 12;
    if (time === 'afternoon') return hour >= 12 && hour < 18;
    if (time === 'evening') return hour >= 18;
    return true;
}

export type FreedSlot = {
    /** Día de la semana (0 = domingo) y hora en la zona del negocio. */
    weekday: number;
    hour: number;
    serviceId: string | null;
    /** «sábado 6 de diciembre a las 15:00», para el mensaje. */
    label: string;
};

/** ¿Le sirve a esta persona el horario que se liberó? */
export function waitlistEntryMatchesSlot(entry: WaitlistEntry, slot: FreedSlot): boolean {
    if (entry.preferredDays.length > 0 && !entry.preferredDays.includes(slot.weekday)) return false;
    if (!matchesPreferredTime(entry.preferredTime, slot.hour)) return false;
    if (entry.serviceId && slot.serviceId && entry.serviceId !== slot.serviceId) return false;
    return true;
}

function preferenceLabel(entry: WaitlistEntry): string {
    const days = entry.preferredDays.length === 0 || entry.preferredDays.length === 7
        ? 'Cualquier día'
        : WEEK_DAYS.filter((day) => entry.preferredDays.includes(day.value)).map((day) => day.long).join(', ');
    return `${days} · ${TIME_LABELS[entry.preferredTime] ?? TIME_LABELS.any}`;
}

function waitlistMessage(entry: WaitlistEntry, slot: FreedSlot | null): string {
    const firstName = entry.clientName.split(/\s+/)[0] ?? entry.clientName;
    return slot
        ? `Hola ${firstName}, se liberó una hora el ${slot.label}. Como estabas en mi lista de espera, te aviso primero: ¿te la reservo?`
        : `Hola ${firstName}, te escribo porque estás en mi lista de espera. Se liberó una hora: ¿te acomoda que coordinemos?`;
}

type FormState = {
    clientId: string;
    clientName: string;
    clientPhone: string;
    serviceId: string;
    preferredDays: number[];
    preferredTime: WaitlistPreferredTime;
    notes: string;
};

const emptyForm = (): FormState => ({
    clientId: '',
    clientName: '',
    clientPhone: '',
    serviceId: '',
    preferredDays: [],
    preferredTime: 'any',
    notes: '',
});

export function AgendaWaitlistModal({
    entries,
    onEntriesChange,
    clients,
    services,
    vocab,
    freedSlot,
    onSchedule,
    onClose,
}: {
    entries: WaitlistEntry[];
    onEntriesChange: (entries: WaitlistEntry[]) => void;
    clients: AgendaClient[];
    services: AgendaService[];
    vocab: AgendaVocab;
    /** Si se abrió tras una cancelación: muestra primero a quienes les sirve ese horario. */
    freedSlot: FreedSlot | null;
    onSchedule: (entry: WaitlistEntry) => void;
    onClose: () => void;
}) {
    const undo = usePanelUndo();
    const [adding, setAdding] = useState(entries.length === 0);
    const [form, setForm] = useState<FormState>(emptyForm());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const serviceName = (id: string | null) => (id ? services.find((service) => service.id === id)?.name ?? null : null);

    const sorted = useMemo(() => {
        if (!freedSlot) return entries;
        return [...entries].sort((a, b) => Number(waitlistEntryMatchesSlot(b, freedSlot)) - Number(waitlistEntryMatchesSlot(a, freedSlot)));
    }, [entries, freedSlot]);

    const pickClient = (clientId: string) => {
        const client = clients.find((item) => item.id === clientId);
        setForm((prev) => ({
            ...prev,
            clientId,
            clientName: client ? `${client.firstName} ${client.lastName ?? ''}`.trim() : prev.clientName,
            clientPhone: client ? (resolveClientWhatsAppPhone(client.whatsapp, client.phone) ?? client.phone ?? '') : prev.clientPhone,
        }));
    };

    const toggleDay = (day: number) => {
        setForm((prev) => ({
            ...prev,
            preferredDays: prev.preferredDays.includes(day) ? prev.preferredDays.filter((item) => item !== day) : [...prev.preferredDays, day],
        }));
    };

    const submit = async () => {
        setError('');
        if (!form.clientName.trim()) {
            setError(`Indica el nombre del ${vocab.client}.`);
            return;
        }
        setSaving(true);
        const result = await createWaitlistEntry({
            clientId: form.clientId || null,
            clientName: form.clientName.trim(),
            clientPhone: form.clientPhone.trim() || null,
            serviceId: form.serviceId || null,
            preferredDays: form.preferredDays,
            preferredTime: form.preferredTime,
            notes: form.notes.trim() || null,
        });
        setSaving(false);
        if (!result.ok || !result.entry) {
            setError(result.error ?? 'No pudimos agregarlo a la lista de espera.');
            return;
        }
        onEntriesChange([...entries, result.entry]);
        setForm(emptyForm());
        setAdding(false);
    };

    const markContacted = async (entry: WaitlistEntry) => {
        if (entry.status === 'contacted') return;
        const result = await updateWaitlistEntry(entry.id, { status: 'contacted' });
        if (result.ok && result.entry) onEntriesChange(entries.map((item) => (item.id === entry.id ? result.entry! : item)));
    };

    const remove = (entry: WaitlistEntry) => {
        const snapshot = entries;
        onEntriesChange(entries.filter((item) => item.id !== entry.id));
        undo.run({
            message: `Quitaste a ${entry.clientName} de la lista de espera`,
            commit: () => deleteWaitlistEntry(entry.id),
            revert: () => onEntriesChange(snapshot),
            errorMessage: 'No pudimos quitarlo de la lista.',
        });
    };

    const matchingCount = freedSlot ? entries.filter((entry) => waitlistEntryMatchesSlot(entry, freedSlot)).length : 0;

    return (
        <AgendaScrollModal
            title="Lista de espera"
            onClose={onClose}
            size="lg"
            footer={adding ? (
                <div className="flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => { setAdding(false); setError(''); }}
                        className="agenda-panel-btn-outline border px-4 transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-10 rounded-button text-sm font-medium"
                    >
                        {entries.length === 0 ? 'Cerrar' : 'Volver a la lista'}
                    </button>
                    <button
                        type="button"
                        onClick={() => void submit()}
                        disabled={saving}
                        className="agenda-panel-btn-accent inline-flex items-center gap-1.5 px-4 disabled:opacity-60 justify-center h-10 rounded-button text-sm font-medium"
                    >
                        {saving ? <IconLoader2 size={15} className="animate-spin" aria-hidden /> : <IconPlus size={15} aria-hidden />}
                        Agregar a la lista
                    </button>
                </div>
            ) : (
                <div className="flex justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => setAdding(true)}
                        className="agenda-panel-btn-outline inline-flex items-center gap-1.5 border px-4 transition-colors hover:bg-(--bg-subtle) justify-center h-10 rounded-button text-sm font-medium"
                    >
                        <IconPlus size={15} aria-hidden /> Agregar persona
                    </button>
                    <button type="button" onClick={onClose} className="agenda-panel-btn-outline border px-4 transition-colors hover:bg-(--bg-subtle) inline-flex items-center justify-center h-10 rounded-button text-sm font-medium">
                        Cerrar
                    </button>
                </div>
            )}
        >
            {adding ? (
                <div className="flex flex-col gap-4">
                    <p className="text-sm agenda-panel-muted">
                        Anota a quien quiere una hora antes. Cuando se cancele una cita te avisamos quiénes esperan ese horario.
                    </p>
                    {clients.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium" htmlFor="waitlist-client">{vocab.Client}</label>
                            <select id="waitlist-client" className="field-input" value={form.clientId} onChange={(event) => pickClient(event.target.value)}>
                                <option value="">+ {vocab.Client} nuevo</option>
                                {clients.map((client) => (
                                    <option key={client.id} value={client.id}>{`${client.firstName} ${client.lastName ?? ''}`.trim()}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {!form.clientId && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium" htmlFor="waitlist-name">Nombre *</label>
                                <input id="waitlist-name" className="field-input" value={form.clientName} maxLength={160} onChange={(event) => setForm((prev) => ({ ...prev, clientName: event.target.value }))} placeholder="María González" />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs font-medium" htmlFor="waitlist-phone">Teléfono / WhatsApp</label>
                                <input id="waitlist-phone" type="tel" className="field-input" value={form.clientPhone} maxLength={30} onChange={(event) => setForm((prev) => ({ ...prev, clientPhone: event.target.value }))} placeholder="+56 9 1234 5678" />
                            </div>
                        </div>
                    )}
                    {services.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs font-medium" htmlFor="waitlist-service">Servicio</label>
                            <select id="waitlist-service" className="field-input" value={form.serviceId} onChange={(event) => setForm((prev) => ({ ...prev, serviceId: event.target.value }))}>
                                <option value="">Cualquiera</option>
                                {services.map((service) => (
                                    <option key={service.id} value={service.id}>{service.name}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium">Días que le acomodan <span className="font-normal agenda-panel-muted">(ninguno = cualquiera)</span></span>
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Días que le acomodan">
                            {WEEK_DAYS.map((day) => {
                                const active = form.preferredDays.includes(day.value);
                                return (
                                    <button
                                        key={day.value}
                                        type="button"
                                        aria-pressed={active}
                                        aria-label={day.long}
                                        onClick={() => toggleDay(day.value)}
                                        className={`h-9 w-9 rounded-full border text-xs font-semibold transition-colors ${active ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink)' : 'border-(--border) agenda-panel-muted hover:bg-(--bg-subtle)'}`}
                                    >
                                        {day.short}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium">Horario</span>
                        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Horario">
                            {(Object.keys(TIME_LABELS) as WaitlistPreferredTime[]).map((time) => {
                                const active = form.preferredTime === time;
                                return (
                                    <button
                                        key={time}
                                        type="button"
                                        role="radio"
                                        aria-checked={active}
                                        onClick={() => setForm((prev) => ({ ...prev, preferredTime: time }))}
                                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${active ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink)' : 'border-(--border) agenda-panel-muted hover:bg-(--bg-subtle)'}`}
                                    >
                                        {TIME_LABELS[time]}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium" htmlFor="waitlist-notes">Nota (opcional)</label>
                        <input id="waitlist-notes" className="field-input" value={form.notes} maxLength={280} onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))} placeholder="Ej: prefiere después del trabajo" />
                    </div>
                    {error ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
                </div>
            ) : (
                <div className="flex flex-col gap-3">
                    {freedSlot && (
                        <p className="rounded-xl border border-(--accent-border) bg-(--accent-soft) p-3 text-sm text-(--accent-ink)">
                            Se liberó el {freedSlot.label}.{' '}
                            {matchingCount > 0
                                ? `${matchingCount === 1 ? 'A 1 persona le sirve' : `A ${matchingCount} personas les sirve`} ese horario: aparecen primero.`
                                : 'Nadie pidió justo ese horario, pero puedes ofrecérselo a cualquiera.'}
                        </p>
                    )}
                    {sorted.map((entry) => {
                        const phone = entry.clientPhone ? resolveClientWhatsAppPhone(entry.clientPhone, entry.clientPhone) : null;
                        const matches = freedSlot ? waitlistEntryMatchesSlot(entry, freedSlot) : false;
                        const service = serviceName(entry.serviceId);
                        return (
                            <div
                                key={entry.id}
                                className={`flex flex-col gap-3 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${matches ? 'border-(--accent-border)' : 'border-(--border)'}`}
                            >
                                <div className="min-w-0">
                                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold agenda-panel-fg">
                                        {entry.clientName}
                                        {entry.status === 'contacted' && (
                                            <span className="inline-flex items-center gap-0.5 rounded-full bg-(--bg-muted) px-1.5 py-0.5 text-[10px] font-medium agenda-panel-muted">
                                                <IconCheck size={10} aria-hidden /> Contactado
                                            </span>
                                        )}
                                    </p>
                                    <p className="mt-0.5 text-xs agenda-panel-muted">
                                        {[service, preferenceLabel(entry)].filter(Boolean).join(' · ')}
                                    </p>
                                    {entry.notes ? <p className="mt-0.5 text-xs agenda-panel-muted">{entry.notes}</p> : null}
                                </div>
                                <div className="flex shrink-0 flex-wrap gap-1.5">
                                    {phone && (
                                        <a
                                            href={buildWhatsAppClickUrl(phone, waitlistMessage(entry, freedSlot))}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => void markContacted(entry)}
                                            className="inline-flex items-center gap-1.5 border border-(--border) px-2.5 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                                        >
                                            <IconBrandWhatsapp size={14} style={{ color: 'var(--brand-whatsapp)' }} aria-hidden /> Avisar
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => onSchedule(entry)}
                                        className="inline-flex items-center gap-1.5 border border-(--border) px-2.5 transition-colors hover:bg-(--bg-subtle) agenda-panel-btn-outline justify-center h-9 rounded-button text-sm font-medium"
                                    >
                                        <IconCalendarPlus size={14} aria-hidden /> Agendar
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => remove(entry)}
                                        aria-label={`Quitar a ${entry.clientName} de la lista`}
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-button border border-(--border) transition-colors hover:bg-red-500/10 disabled:opacity-50"
                                        style={{ color: 'var(--color-error)' }}
                                    >
                                        <IconTrash size={13} aria-hidden />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </AgendaScrollModal>
    );
}

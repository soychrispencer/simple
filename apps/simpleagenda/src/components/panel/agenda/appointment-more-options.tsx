import { useState } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import type { AgendaLocation, AgendaService } from '@/lib/agenda-api';
import { appointmentModalityOptions, defaultPresentialLocation } from './agenda-helpers';
import type { AppointmentForm, SetAppointmentForm } from './appointment-form';

type AppointmentMoreOptionsProps = {
    form: AppointmentForm;
    setForm: SetAppointmentForm;
    services: AgendaService[];
    locations: AgendaLocation[];
    dayModality: 'online' | 'presential' | null;
};

/** Duración, modalidad, ubicación, repetición y notas internas. */
export function AppointmentMoreOptions({ form, setForm, services, locations, dayModality }: AppointmentMoreOptionsProps) {
    const [open, setOpen] = useState(false);
    const summary = [
        `${form.durationMinutes} min`,
        form.modality === 'presential' ? (form.location ? 'Presencial' : 'Presencial · sin lugar') : 'Online',
        form.recurrenceFrequency !== 'none' ? `Se repite (${form.recurrenceCount})` : null,
        form.internalNotes.trim() ? 'Con nota' : null,
    ].filter(Boolean).join(' · ');

    return (
        <div className="rounded-xl border border-(--border)">
            <button
                type="button"
                onClick={() => setOpen((open) => !open)}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-(--bg-subtle)"
            >
                <span className="text-sm font-medium">Más opciones</span>
                <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-xs agenda-panel-muted">{summary}</span>
                    <IconChevronDown size={15} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
                </span>
            </button>
            {open && (
        <div className="flex flex-col gap-4 border-t p-3 border-(--border)">
        <div className="flex flex-col gap-1.5">
            <label htmlFor="agenda-agenda-duracion-min-2" className="text-xs font-medium">Duración (min)</label>
            <input id="agenda-agenda-duracion-min-2"
                type="number"
                min={15}
                step={5}
                value={form.durationMinutes}
                onChange={(e) => setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                className="field-input"
            />
        </div>

        {/* Modality */}
        {(() => {
            const selectedService = services.find((s) => s.id === form.serviceId);
            const modalityOptions = appointmentModalityOptions(selectedService);
            if (modalityOptions.length <= 1) return null;
            return (
        <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium">Modalidad</label>
            <div className="flex gap-2">
                {modalityOptions.map((m) => (
                    <button
                        key={m}
                        type="button"
                        onClick={() => setForm((p) => ({
                            ...p,
                            modality: m,
                            location: m === 'presential' ? (p.location || defaultPresentialLocation(locations)) : '',
                        }))}
                        className={`flex-1 py-2 rounded-xl border text-sm transition-colors ${form.modality === m
                            ? 'border-(--signal) bg-(--signal)/15 font-semibold text-(--accent-ink)'
                            : 'border-(--border) text-(--fg-secondary)'}`}
                    >
                        {m === 'online' ? 'Online' : 'Presencial'}
                    </button>
                ))}
            </div>
        </div>
            );
        })()}

        {dayModality && form.modality !== dayModality ? (
            <p className="text-xs text-fg-muted">
                Según tu horario, ese día atiendes solo {dayModality === 'online' ? 'online' : 'presencial'}. Puedes agendar igual si lo acordaron.
            </p>
        ) : null}

        {/* Location (presential only) */}
        {form.modality === 'presential' && (
            <div className="flex flex-col gap-1.5">
                <label htmlFor="agenda-agenda-ubicacion" className="text-xs font-medium">Ubicación</label>
                {locations.filter((l) => l.isActive).length > 0 ? (
                    <select id="agenda-agenda-ubicacion"
                        value={form.location}
                        onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                        className="field-input"
                    >
                        <option value="">— Sin especificar —</option>
                        {locations.filter((l) => l.isActive).map((l) => (
                            <option key={l.id} value={l.addressLine || l.name}>
                                {l.name}{l.addressLine ? ` — ${l.addressLine}` : ''}
                            </option>
                        ))}
                    </select>
                ) : (
                    <input
                        type="text"
                        placeholder="Dirección o nombre del lugar"
                        value={form.location}
                        onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                        className="field-input"
                    />
                )}
            </div>
        )}

        {/* Recurrence */}
        <div className="flex flex-col gap-1.5">
            <label htmlFor="agenda-agenda-se-repite" className="text-xs font-medium">¿Se repite?</label>
            <div className="flex items-center gap-2 flex-wrap">
                <select id="agenda-agenda-se-repite"
                    value={form.recurrenceFrequency}
                    onChange={(e) => setForm((p) => ({ ...p, recurrenceFrequency: e.target.value as typeof p.recurrenceFrequency, recurrenceCount: e.target.value === 'none' ? 1 : Math.max(2, p.recurrenceCount) }))}
                    className="field-input"
                >
                    <option value="none">No se repite</option>
                    <option value="weekly">Cada semana</option>
                    <option value="biweekly">Cada dos semanas</option>
                    <option value="monthly">Cada mes</option>
                </select>
                {form.recurrenceFrequency !== 'none' && (
                    <>
                        <input aria-label="Cantidad de repeticiones"
                            type="number"
                            min={2}
                            max={52}
                            value={form.recurrenceCount}
                            onChange={(e) => {
                                const v = Math.max(2, Math.min(52, Number(e.target.value) || 2));
                                setForm((p) => ({ ...p, recurrenceCount: v }));
                            }}
                            className="field-input w-16 text-center"
                        />
                        <span className="text-xs whitespace-nowrap">
                            sesiones en total
                        </span>
                    </>
                )}
            </div>
        </div>

        {/* Notas internas */}
        <div className="flex flex-col gap-1.5">
            <label htmlFor="agenda-agenda-notas-internas-2" className="text-xs font-medium">Notas internas</label>
            <textarea id="agenda-agenda-notas-internas-2"
                value={form.internalNotes}
                onChange={(e) => setForm((p) => ({ ...p, internalNotes: e.target.value }))}
                rows={2}
                placeholder="Solo visibles para ti (opcional)"
                className="field-input resize-none"
            />
        </div>

        </div>
            )}
        </div>
    );
}

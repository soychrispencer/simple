'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { IconCheck, IconMapPin, IconPlus, IconUser, IconUsersGroup, IconX } from '@tabler/icons-react';
import { ModernDateInput, ModernTimeSelect, buildTimeSlotOptions } from '../modern-datetime-input.js';
import type { AgendaPreconsultField } from '@simple/utils';
import { type AgendaServiceKind } from '@simple/utils';
import { PanelField } from './panel-display.js';
import { PanelSwitch } from './panel-primitives.js';
import { PANEL_INPUT_CLASS } from './panel-form-classes.js';
import { BusinessCatalogAgendaPreconsultFields } from './business-catalog-agenda-preconsult-fields.js';

export type AgendaCatalogServiceExtraValues = {
    kind: AgendaServiceKind;
    /** Fechas de la sesión grupal en hora local: "2026-12-20T18:00". */
    sessionDates: string[];
    repeatWeekly: boolean;
    capacity: string;
    location: string;
    meetingUrl: string;
    isOnline: boolean;
    isPresential: boolean;
};

export type AgendaSavedLocationOption = {
    id: string;
    name: string;
    addressLine: string;
    city?: string | null;
};

export type BusinessCatalogAgendaServiceFieldsProps = {
    values: AgendaCatalogServiceExtraValues;
    onChange: <K extends keyof AgendaCatalogServiceExtraValues>(key: K, value: AgendaCatalogServiceExtraValues[K]) => void;
    preconsultFields?: AgendaPreconsultField[];
    onPreconsultFieldsChange?: (fields: AgendaPreconsultField[]) => void;
    /** Oculta el selector de tipo cuando se renderiza en la parte superior del modal. */
    showKindField?: boolean;
    /** Muestra o no las preguntas al reservar inline (pueden ubicarse en Opciones avanzadas). */
    showPreconsult?: boolean;
    /** Bloquea "Sesión grupal" para cuentas en Plan Gratis con aviso claro. */
    groupDisabled?: boolean;
    /** Ubicaciones guardadas en Perfil para evitar re-escribir la dirección en sesiones grupales. */
    savedLocations?: AgendaSavedLocationOption[];
    /** Enlace de reuniones del profesional, para no tener que pegarlo en cada sesión online. */
    defaultMeetingUrl?: string | null;
};

const formatSavedLocationLabel = (loc: AgendaSavedLocationOption): string =>
    loc.city ? `${loc.name} — ${loc.addressLine}, ${loc.city}` : `${loc.name} — ${loc.addressLine}`;

export function AgendaServiceKindSelector({
    value,
    onChange,
    groupDisabled = false,
}: {
    value: AgendaServiceKind;
    onChange: (kind: AgendaServiceKind) => void;
    groupDisabled?: boolean;
}) {
    const isGroupLocked = groupDisabled && value !== 'group_event';
    const options: Array<{
        id: AgendaServiceKind;
        title: string;
        subtitle: string;
        icon: typeof IconUser;
        proBadge?: boolean;
        disabled?: boolean;
    }> = [
        {
            id: 'appointment',
            title: 'Cita individual',
            subtitle: 'Sesión 1 a 1 en tus horarios disponibles.',
            icon: IconUser,
        },
        {
            id: 'group_event',
            title: 'Sesión grupal',
            subtitle: 'Taller o clase con cupos, en las fechas que elijas.',
            icon: IconUsersGroup,
            proBadge: groupDisabled,
            disabled: isGroupLocked,
        },
    ];

    return (
        <PanelField label="Tipo de servicio" className="md:col-span-2">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {options.map((option) => {
                    const active = value === option.id;
                    const Icon = option.icon;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            disabled={option.disabled}
                            aria-pressed={active}
                            onClick={() => onChange(option.id)}
                            className={[
                                'relative flex items-start gap-3 rounded-xl border-2 p-3 text-left transition',
                                active
                                    ? 'border-(--signal,var(--accent)) bg-[color-mix(in_srgb,var(--signal,var(--accent))_18%,transparent)]'
                                    : 'border-border bg-surface hover:border-(--fg-muted)/40',
                                option.disabled ? 'cursor-not-allowed opacity-65' : '',
                            ].join(' ')}
                        >
                            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active ? 'bg-(--signal,var(--accent)) text-[color:var(--signal-contrast,var(--accent-contrast))]' : 'bg-(--bg-muted) text-fg-muted'}`}>
                                <Icon size={16} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                                    {option.title}
                                    {option.proBadge ? (
                                        <span className="rounded-full bg-(--accent-soft) px-2 py-0.5 text-2xs font-semibold text-accent-ink">
                                            Pro
                                        </span>
                                    ) : null}
                                </span>
                                <span className="mt-0.5 block text-xs leading-snug text-fg-muted">{option.subtitle}</span>
                            </span>
                            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full ${active ? 'bg-(--signal,var(--accent)) text-[color:var(--signal-contrast,var(--accent-contrast))]' : 'border border-border'}`} aria-hidden>
                                {active ? <IconCheck size={13} stroke={3} /> : null}
                            </span>
                        </button>
                    );
                })}
            </div>
            {groupDisabled ? (
                <p className="mt-2 text-xs text-fg-muted">
                    Las sesiones grupales con cupos están incluidas desde Plan Pro.{' '}
                    <Link href="/panel/mi-negocio/plan" className="font-semibold text-accent-ink hover:underline">
                        Ver planes →
                    </Link>
                </p>
            ) : null}
        </PanelField>
    );
}

export function BusinessCatalogAgendaServiceFields({
    values,
    onChange,
    preconsultFields,
    onPreconsultFieldsChange,
    showKindField = true,
    showPreconsult = true,
    groupDisabled = false,
    savedLocations = [],
    defaultMeetingUrl,
}: BusinessCatalogAgendaServiceFieldsProps) {
    const isGroup = values.kind === 'group_event';
    const activeLocations = savedLocations.filter((loc) => Boolean(loc.addressLine?.trim()));
    const modality = values.isOnline && values.isPresential ? 'both' : values.isPresential ? 'presential' : 'online';
    const sessionDates = values.sessionDates.length > 0 ? values.sessionDates : [''];
    const timeOptionsFor = (time: string) => {
        const options = buildTimeSlotOptions(6, 23, 15);
        if (time && !options.some((option) => option.value === time)) options.push({ value: time, label: time });
        return options;
    };
    // Elegir la hora antes que la fecha propone hoy; elegir la fecha propone las 10:00.
    const setSession = (index: number, date: string, time: string) => {
        const day = date || (time ? new Date().toLocaleDateString('en-CA') : '');
        onChange('sessionDates', sessionDates.map((item, i) => (i === index ? (day ? `${day}T${time || '10:00'}` : '') : item)));
    };

    // La dirección y el enlace ya guardados se rellenan una vez; después se pueden cambiar.
    const filled = useRef({ location: false, meetingUrl: false });
    const firstLocation = activeLocations[0] ? formatSavedLocationLabel(activeLocations[0]) : '';
    useEffect(() => {
        if (!isGroup) return;
        if (values.isPresential && firstLocation && !values.location && !filled.current.location) {
            filled.current.location = true;
            onChange('location', firstLocation);
        }
        if (values.isOnline && defaultMeetingUrl && !values.meetingUrl && !filled.current.meetingUrl) {
            filled.current.meetingUrl = true;
            onChange('meetingUrl', defaultMeetingUrl);
        }
    }, [isGroup, values.isPresential, values.isOnline, values.location, values.meetingUrl, firstLocation, defaultMeetingUrl, onChange]);

    return (
        <>
            {showKindField ? (
                <AgendaServiceKindSelector
                    value={values.kind}
                    onChange={(nextKind) => onChange('kind', nextKind)}
                    groupDisabled={groupDisabled}
                />
            ) : null}

            {isGroup ? (
                <>
                    <p className="rounded-xl bg-bg-subtle px-3 py-2 text-xs text-fg-secondary md:col-span-2">
                        Se publica en tu página: cada persona reserva su cupo y la fecha se cierra cuando se llena.
                    </p>
                    <div className="space-y-2 md:col-span-2">
                        {sessionDates.map((value, index) => {
                            const [date = '', time = ''] = value.split('T');
                            return (
                                <div key={index} className="flex items-end gap-2">
                                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                                        <PanelField label={index === 0 ? 'Fecha' : `Fecha ${index + 1}`} required={index === 0}>
                                            <ModernDateInput value={date} onChange={(next) => setSession(index, next, time)} ariaLabel={`Fecha ${index + 1} de la sesión`} />
                                        </PanelField>
                                        <PanelField label="Hora" required={index === 0}>
                                            <ModernTimeSelect value={time} onChange={(next) => setSession(index, date, next)} options={timeOptionsFor(time)} ariaLabel={`Hora ${index + 1} de la sesión`} />
                                        </PanelField>
                                    </div>
                                    {sessionDates.length > 1 ? (
                                        <button
                                            type="button"
                                            className="flex size-10 shrink-0 items-center justify-center rounded-button text-fg-muted hover:bg-(--bg-muted) hover:text-fg"
                                            aria-label={`Quitar la fecha ${index + 1}`}
                                            onClick={() => onChange('sessionDates', sessionDates.filter((_, i) => i !== index))}
                                        >
                                            <IconX size={16} />
                                        </button>
                                    ) : null}
                                </div>
                            );
                        })}
                        {sessionDates.length < 30 ? (
                            <button type="button" className="inline-flex items-center gap-1.5 text-sm font-medium text-accent-ink hover:underline" onClick={() => onChange('sessionDates', [...sessionDates, ''])}>
                                <IconPlus size={15} />
                                Agregar otra fecha
                            </button>
                        ) : null}
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 md:col-span-2">
                        <div>
                            <p className="text-sm font-medium">Se repite cada semana</p>
                            <p className="text-xs text-fg-muted">Mismo día y hora. Para saltar una semana, bloquea ese horario en tu agenda.</p>
                        </div>
                        <PanelSwitch checked={values.repeatWeekly} onChange={(next) => onChange('repeatWeekly', next)} ariaLabel="Se repite cada semana" />
                    </div>
                    <PanelField label="Cupo máximo" required>
                        <input
                            type="number"
                            min={1}
                            className={PANEL_INPUT_CLASS}
                            value={values.capacity}
                            onChange={(e) => onChange('capacity', e.target.value)}
                        />
                    </PanelField>
                </>
            ) : null}

            <PanelField label="Modalidad" className="md:col-span-2">
                <div role="radiogroup" aria-label="Modalidad" className="grid grid-cols-3 gap-1 rounded-full border border-border p-1">
                    {([['online', 'Online'], ['presential', 'Presencial'], ['both', 'Ambas']] as const).map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={modality === value}
                            onClick={() => {
                                onChange('isOnline', value !== 'presential');
                                onChange('isPresential', value !== 'online');
                            }}
                            className={`h-9 rounded-full text-sm transition-colors ${modality === value
                                ? 'bg-(--signal,var(--accent)) font-semibold text-[color:var(--signal-contrast,var(--accent-contrast))]'
                                : 'text-fg-muted hover:text-fg'}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </PanelField>

            {isGroup && values.isPresential ? (
                <PanelField label="Dirección" required className="md:col-span-2">
                    {activeLocations.length > 0 ? (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                            {activeLocations.map((loc) => {
                                const formatted = formatSavedLocationLabel(loc);
                                const selected = values.location.trim() === formatted;
                                return (
                                    <button
                                        key={loc.id}
                                        type="button"
                                        onClick={() => onChange('location', formatted)}
                                        className={[
                                            'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition',
                                            selected
                                                ? 'border-(--signal,var(--accent)) bg-(--accent-soft)/50 font-semibold text-accent-ink'
                                                : 'border-border bg-bg-subtle text-fg-secondary hover:text-fg',
                                        ].join(' ')}
                                    >
                                        <IconMapPin size={12} />
                                        {loc.name}
                                    </button>
                                );
                            })}
                        </div>
                    ) : null}
                    <input
                        type="text"
                        className={PANEL_INPUT_CLASS}
                        value={values.location}
                        onChange={(e) => onChange('location', e.target.value)}
                        placeholder="Av. Providencia 123, Of. 301"
                    />
                </PanelField>
            ) : null}

            {isGroup && values.isOnline ? (
                <PanelField label="Link de reunión" hint={defaultMeetingUrl ? 'Usamos tu enlace de reuniones; puedes cambiarlo para esta sesión.' : 'Opcional.'} className="md:col-span-2">
                    <input
                        type="url"
                        className={PANEL_INPUT_CLASS}
                        value={values.meetingUrl}
                        onChange={(e) => onChange('meetingUrl', e.target.value)}
                        placeholder="https://meet.google.com/..."
                    />
                </PanelField>
            ) : null}

            {showPreconsult && !isGroup && preconsultFields && onPreconsultFieldsChange ? (
                <BusinessCatalogAgendaPreconsultFields
                    fields={preconsultFields}
                    onChange={onPreconsultFieldsChange}
                />
            ) : null}
        </>
    );
}

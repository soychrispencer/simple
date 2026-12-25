'use client';

import { useState } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import {
    AGENDA_ACQUISITION_SOURCE_LABELS,
    AGENDA_CLIENT_ADVANCE_PAYMENT_LABELS,
    type AgendaClientAdvancePayment,
    AGENDA_HEALTH_INSURANCE_LABELS,
    type AgendaAcquisitionSource,
    type AgendaClient,
    type AgendaHealthInsurance,
} from '@/lib/agenda-api';
import type { AgendaVocab } from '@/lib/vocabulary';

export type ClientFormValues = {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    /** Solo si es distinto del teléfono. */
    whatsapp: string;
    rut: string;
    dateOfBirth: string;
    gender: string;
    occupation: string;
    city: string;
    acquisitionSource: AgendaAcquisitionSource | '';
    referredByClientId: string;
    /** Texto libre: detalle de «Otro» o quién recomendó si no está en la lista. */
    referredBy: string;
    healthInsurance: AgendaHealthInsurance | '';
    advancePayment: AgendaClientAdvancePayment | '';
    internalNotes: string;
};

export const emptyClientForm = (): ClientFormValues => ({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    whatsapp: '',
    rut: '',
    dateOfBirth: '',
    gender: '',
    occupation: '',
    city: '',
    acquisitionSource: '',
    referredByClientId: '',
    referredBy: '',
    healthInsurance: '',
    advancePayment: '',
    internalNotes: '',
});

export function clientToFormValues(client: AgendaClient): ClientFormValues {
    const phone = client.phone ?? '';
    const whatsapp = client.whatsapp ?? '';
    return {
        firstName: client.firstName,
        lastName: client.lastName ?? '',
        email: client.email ?? '',
        phone: phone || whatsapp,
        whatsapp: whatsapp && whatsapp !== phone && phone ? whatsapp : '',
        rut: client.rut ?? '',
        dateOfBirth: client.dateOfBirth ?? '',
        gender: client.gender ?? '',
        occupation: client.occupation ?? '',
        city: client.city ?? '',
        acquisitionSource: client.acquisitionSource ?? '',
        referredByClientId: client.referredByClientId ?? '',
        referredBy: client.referredBy ?? '',
        healthInsurance: client.healthInsurance ?? '',
        advancePayment: client.advancePayment ?? '',
        internalNotes: client.internalNotes ?? '',
    };
}

/** Cuerpo para crear o actualizar: el WhatsApp es el teléfono salvo que se indique otro. */
export function formValuesToClientBody(values: ClientFormValues): Partial<AgendaClient> {
    const phone = values.phone.trim() || null;
    return {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim() || null,
        email: values.email.trim() || null,
        phone,
        whatsapp: values.whatsapp.trim() || phone,
        rut: values.rut.trim() || null,
        dateOfBirth: values.dateOfBirth || null,
        gender: values.gender || null,
        occupation: values.occupation.trim() || null,
        city: values.city.trim() || null,
        acquisitionSource: values.acquisitionSource || null,
        referredByClientId: values.acquisitionSource === 'referral' ? values.referredByClientId || null : null,
        referredBy: values.acquisitionSource === 'referral' || values.acquisitionSource === 'other' ? values.referredBy.trim() || null : null,
        healthInsurance: values.healthInsurance || null,
        advancePayment: values.advancePayment || null,
        internalNotes: values.internalNotes.trim() || null,
    };
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={htmlFor} className="text-xs font-medium agenda-panel-fg">{label}</label>
            {children}
        </div>
    );
}

/**
 * Formulario de cliente: nombre, teléfono y correo a la vista; el resto en «Más datos».
 * Se usa al crear y al editar.
 */
export function ClientFormFields({
    values,
    onChange,
    vocab,
    clients,
    excludeClientId,
    defaultExpanded = false,
    idPrefix,
}: {
    values: ClientFormValues;
    onChange: (next: ClientFormValues) => void;
    vocab: AgendaVocab;
    /** Para elegir quién lo recomendó. */
    clients: AgendaClient[];
    excludeClientId?: string;
    defaultExpanded?: boolean;
    idPrefix: string;
}) {
    const [expanded, setExpanded] = useState(defaultExpanded);
    const set = <K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) => onChange({ ...values, [key]: value });
    const isHealth = vocab.noun === 'paciente';
    const referrers = clients.filter((client) => client.id !== excludeClientId);
    const filledExtras = [
        values.acquisitionSource ? AGENDA_ACQUISITION_SOURCE_LABELS[values.acquisitionSource] : '',
        isHealth && values.healthInsurance ? AGENDA_HEALTH_INSURANCE_LABELS[values.healthInsurance] : '',
        values.advancePayment === 'required' ? 'Paga por adelantado' : values.advancePayment === 'exempt' ? 'Sin pago anticipado' : '',
        values.rut ? 'RUT' : '',
        values.dateOfBirth ? 'Nacimiento' : '',
        values.internalNotes ? 'Notas' : '',
    ].filter(Boolean);

    return (
        <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Nombre *" htmlFor={`${idPrefix}-first-name`}>
                    <input id={`${idPrefix}-first-name`} type="text" value={values.firstName} onChange={(e) => set('firstName', e.target.value)} placeholder="María" className="field-input" autoComplete="off" />
                </Field>
                <Field label="Apellido" htmlFor={`${idPrefix}-last-name`}>
                    <input id={`${idPrefix}-last-name`} type="text" value={values.lastName} onChange={(e) => set('lastName', e.target.value)} placeholder="González" className="field-input" autoComplete="off" />
                </Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Teléfono / WhatsApp" htmlFor={`${idPrefix}-phone`}>
                    <input id={`${idPrefix}-phone`} type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+56 9 1234 5678" className="field-input" autoComplete="off" />
                </Field>
                <Field label="Correo" htmlFor={`${idPrefix}-email`}>
                    <input id={`${idPrefix}-email`} type="email" value={values.email} onChange={(e) => set('email', e.target.value)} placeholder="maria@ejemplo.cl" className="field-input" autoComplete="off" />
                </Field>
            </div>

            <div className="rounded-xl border border-(--border)">
                <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpanded((value) => !value)}
                    className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
                >
                    <span className="text-sm font-semibold agenda-panel-fg">Más datos</span>
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-xs agenda-panel-muted">
                            {filledExtras.length > 0 ? filledExtras.join(' · ') : `Cómo llegó, ${isHealth ? 'previsión, ' : ''}RUT, notas…`}
                        </span>
                        <IconChevronDown size={15} className={`shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />
                    </span>
                </button>
                {expanded && (
                    <div className="flex flex-col gap-4 border-t border-(--border) p-3">
                        <Field label="¿Cómo llegó?">
                            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="¿Cómo llegó?">
                                {(Object.keys(AGENDA_ACQUISITION_SOURCE_LABELS) as AgendaAcquisitionSource[]).map((source) => {
                                    const active = values.acquisitionSource === source;
                                    return (
                                        <button
                                            key={source}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            onClick={() => set('acquisitionSource', active ? '' : source)}
                                            className={`rounded-button border px-3 py-1.5 text-xs font-medium transition-colors ${active ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink)' : 'border-(--border) agenda-panel-muted hover:bg-(--bg-subtle)'}`}
                                        >
                                            {AGENDA_ACQUISITION_SOURCE_LABELS[source]}
                                        </button>
                                    );
                                })}
                            </div>
                        </Field>
                        {values.acquisitionSource === 'referral' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Field label={`¿Qué ${vocab.client} lo recomendó?`} htmlFor={`${idPrefix}-referrer`}>
                                    <select
                                        id={`${idPrefix}-referrer`}
                                        value={values.referredByClientId}
                                        onChange={(e) => set('referredByClientId', e.target.value)}
                                        className="field-input"
                                    >
                                        <option value="">Ninguno de mis {vocab.clients}</option>
                                        {referrers.map((client) => (
                                            <option key={client.id} value={client.id}>{`${client.firstName} ${client.lastName ?? ''}`.trim()}</option>
                                        ))}
                                    </select>
                                </Field>
                                {!values.referredByClientId && (
                                    <Field label="¿Quién?" htmlFor={`${idPrefix}-referred-by`}>
                                        <input id={`${idPrefix}-referred-by`} type="text" value={values.referredBy} onChange={(e) => set('referredBy', e.target.value)} placeholder="Ej: un amigo, otro profesional" className="field-input" />
                                    </Field>
                                )}
                            </div>
                        )}
                        {values.acquisitionSource === 'other' && (
                            <Field label="¿Cuál?" htmlFor={`${idPrefix}-referred-by`}>
                                <input id={`${idPrefix}-referred-by`} type="text" value={values.referredBy} onChange={(e) => set('referredBy', e.target.value)} placeholder="Ej: un volante, una feria" className="field-input" />
                            </Field>
                        )}
                        {isHealth && (
                            <Field label="Previsión">
                                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Previsión">
                                    {(Object.keys(AGENDA_HEALTH_INSURANCE_LABELS) as AgendaHealthInsurance[]).map((insurance) => {
                                        const active = values.healthInsurance === insurance;
                                        return (
                                            <button
                                                key={insurance}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                onClick={() => set('healthInsurance', active ? '' : insurance)}
                                                className={`rounded-button border px-3 py-1.5 text-xs font-medium transition-colors ${active ? 'border-(--accent-border) bg-(--accent-soft) text-(--accent-ink)' : 'border-(--border) agenda-panel-muted hover:bg-(--bg-subtle)'}`}
                                            >
                                                {AGENDA_HEALTH_INSURANCE_LABELS[insurance]}
                                            </button>
                                        );
                                    })}
                                </div>
                            </Field>
                        )}
                        <Field label="Pago anticipado al reservar" htmlFor={`${idPrefix}-advance-payment`}>
                            <select
                                id={`${idPrefix}-advance-payment`}
                                value={values.advancePayment}
                                onChange={(e) => set('advancePayment', e.target.value as AgendaClientAdvancePayment | '')}
                                className="field-input"
                            >
                                <option value="">Según tu regla general (Cobros)</option>
                                {(Object.keys(AGENDA_CLIENT_ADVANCE_PAYMENT_LABELS) as AgendaClientAdvancePayment[]).map((option) => (
                                    <option key={option} value={option}>{AGENDA_CLIENT_ADVANCE_PAYMENT_LABELS[option]}</option>
                                ))}
                            </select>
                            <p className="text-xs agenda-panel-muted">
                                Aplica cuando reserva desde tu página con el mismo correo y teléfono de esta ficha.
                            </p>
                        </Field>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field label="WhatsApp (si es otro número)" htmlFor={`${idPrefix}-whatsapp`}>
                                <input id={`${idPrefix}-whatsapp`} type="tel" value={values.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="+56 9 1234 5678" className="field-input" />
                            </Field>
                            <Field label="RUT" htmlFor={`${idPrefix}-rut`}>
                                <input id={`${idPrefix}-rut`} type="text" value={values.rut} onChange={(e) => set('rut', e.target.value)} placeholder="12.345.678-9" className="field-input" />
                            </Field>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field label="Fecha de nacimiento" htmlFor={`${idPrefix}-dob`}>
                                <input id={`${idPrefix}-dob`} type="date" value={values.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} className="field-input" />
                            </Field>
                            <Field label="Género" htmlFor={`${idPrefix}-gender`}>
                                <select id={`${idPrefix}-gender`} value={values.gender} onChange={(e) => set('gender', e.target.value)} className="field-input">
                                    <option value="">—</option>
                                    <option value="femenino">Femenino</option>
                                    <option value="masculino">Masculino</option>
                                    <option value="no_binario">No binario</option>
                                    <option value="prefiere_no_decir">Prefiere no decir</option>
                                </select>
                            </Field>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <Field label="Ocupación" htmlFor={`${idPrefix}-occupation`}>
                                <input id={`${idPrefix}-occupation`} type="text" value={values.occupation} onChange={(e) => set('occupation', e.target.value)} placeholder="Ej: Ingeniera" className="field-input" />
                            </Field>
                            <Field label="Ciudad" htmlFor={`${idPrefix}-city`}>
                                <input id={`${idPrefix}-city`} type="text" value={values.city} onChange={(e) => set('city', e.target.value)} placeholder="Santiago" className="field-input" />
                            </Field>
                        </div>
                        <Field label="Notas internas" htmlFor={`${idPrefix}-notes`}>
                            <textarea
                                id={`${idPrefix}-notes`}
                                value={values.internalNotes}
                                onChange={(e) => set('internalNotes', e.target.value)}
                                placeholder={`Notas privadas sobre este ${vocab.client}...`}
                                rows={3}
                                className="field-input resize-none"
                            />
                        </Field>
                    </div>
                )}
            </div>
        </div>
    );
}

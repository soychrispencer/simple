'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { IconAdjustmentsHorizontal, IconArrowRight, IconCalendar, IconMapPin, IconSearch } from '@tabler/icons-react';
import { getCountryByCode, getLocalitiesForRegion, getRegionsForCountry, getSupportedCountries, todayKey } from '@simple/utils';
import { ModernSelect } from '../modern-select.js';
import { ModernDateInput } from '../modern-datetime-input.js';
import type { OperatorSearchFieldId, OperatorSearchShellCopy, OperatorSearchShellValue } from './types.js';

const MODALITY_OPTIONS = [
    { value: 'all', label: 'Online o presencial' },
    { value: 'online', label: 'Online' },
    { value: 'presential', label: 'Presencial' },
];

function formatDay(value: string): string {
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}

export type OperatorSearchShellProps = {
    value: OperatorSearchShellValue;
    onChange: (next: OperatorSearchShellValue) => void;
    onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    fields: OperatorSearchFieldId[];
    copy: OperatorSearchShellCopy;
    loading?: boolean;
    /** Foto detrás del buscador, en la portada. */
    photo?: { src: string; alt: string };
};

/** Buscador: el nombre siempre a la vista; zona y fecha se abren al tocarlas. */
export function OperatorSearchShell({ value, onChange, onSubmit, fields, copy, loading = false, photo }: OperatorSearchShellProps) {
    const [open, setOpen] = useState(false);
    const country = value.country || 'CL';
    const hasCatalog = getCountryByCode(country)?.hasFullCatalog ?? false;
    const regions = getRegionsForCountry(country);
    const regionId = regions.find((region) => region.name === value.region)?.id ?? '';
    const localities = hasCatalog && regionId ? getLocalitiesForRegion(country, regionId) : [];
    const countries = useMemo(() => getSupportedCountries().map((item) => ({ value: item.code, label: item.name })), []);
    const show = (field: OperatorSearchFieldId) => fields.includes(field);
    const update = (patch: Partial<OperatorSearchShellValue>) => onChange({ ...value, ...patch });
    const toggle = () => setOpen((current) => !current);

    const bar = (
        <div className="simple-search">
            <IconSearch size={20} className="shrink-0" aria-hidden />
            <input type="text" value={value.q} onChange={(event) => update({ q: event.target.value })} placeholder={copy.queryPlaceholder} aria-label={copy.queryPlaceholder} enterKeyHint="search" autoComplete="off" />
            <button type="button" className="simple-search__filters" onClick={toggle} aria-expanded={open} aria-label="Más filtros">
                <IconAdjustmentsHorizontal size={20} />
            </button>
            <button type="submit" className="simple-search__go" aria-label="Buscar" disabled={loading}>
                <IconArrowRight size={22} stroke={2} />
            </button>
        </div>
    );

    return (
        <form role="search" className="grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={(event) => { setOpen(false); onSubmit(event); }}>
            {photo ? (
                <div className="simple-cover">
                    <div className="simple-cover__slide" data-active>
                        <img src={photo.src} alt={photo.alt} className="size-full" fetchPriority="high" />
                    </div>
                    {bar}
                </div>
            ) : bar}

            <div className="simple-scroll-row -mx-(--container-pad) px-(--container-pad)" role="group" aria-label="Zona y fecha">
                <button type="button" className="simple-chip" aria-expanded={open} onClick={toggle}>
                    <IconMapPin size={18} aria-hidden /> {value.locality || value.region || 'Todas las zonas'}
                </button>
                {show('date') ? (
                    <button type="button" className="simple-chip" aria-expanded={open} onClick={toggle}>
                        <IconCalendar size={18} aria-hidden /> {value.date ? formatDay(value.date) : 'Cualquier fecha'}
                    </button>
                ) : null}
            </div>

            {open ? (
                <div className="simple-card animate-scale-in grid grid-cols-[minmax(0,1fr)] gap-3 p-4 sm:grid-cols-2 lg:p-5">
                    {show('profession') ? (
                        <Field label="Rubro">
                            <input className="form-input w-full" value={value.profession ?? ''} onChange={(event) => update({ profession: event.target.value })} placeholder={copy.professionPlaceholder ?? 'Psicología, barbería…'} aria-label="Rubro" />
                        </Field>
                    ) : null}
                    {show('modality') ? (
                        <Field label="Modalidad">
                            <ModernSelect value={value.modality ?? 'all'} onChange={(modality) => update({ modality: modality as OperatorSearchShellValue['modality'] })} options={MODALITY_OPTIONS} ariaLabel="Modalidad" />
                        </Field>
                    ) : null}
                    {show('date') ? (
                        <Field label="Fecha">
                            <ModernDateInput min={todayKey()} value={value.date ?? ''} onChange={(date) => update({ date })} placeholder="Cualquier fecha" ariaLabel="Fecha" />
                        </Field>
                    ) : null}
                    {show('country') ? (
                        <Field label="País">
                            <ModernSelect value={country} onChange={(next) => update({ country: next, region: '', locality: '' })} options={countries} ariaLabel="País" />
                        </Field>
                    ) : null}
                    {show('region') ? (
                        <Field label="Región">
                            <ModernSelect
                                value={value.region}
                                onChange={(region) => update({ region, locality: '' })}
                                options={[{ value: '', label: 'Todas las regiones' }, ...regions.map((region) => ({ value: region.name, label: region.name }))]}
                                disabled={!hasCatalog}
                                ariaLabel="Región"
                            />
                        </Field>
                    ) : null}
                    {show('locality') ? (
                        <Field label={copy.localityPlaceholder ?? 'Comuna'}>
                            <ModernSelect
                                value={value.locality}
                                onChange={(locality) => update({ locality })}
                                options={[{ value: '', label: 'Todas' }, ...localities.map((item) => ({ value: item.name, label: item.name }))]}
                                disabled={!hasCatalog || !regionId}
                                ariaLabel={copy.localityPlaceholder ?? 'Comuna'}
                            />
                        </Field>
                    ) : null}
                    <button type="submit" className="simple-chip simple-chip--ink sm:col-span-2 sm:justify-self-end" disabled={loading}>{copy.submitLabel ?? 'Buscar'}</button>
                </div>
            ) : null}
        </form>
    );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="grid gap-1.5">
            <span className="text-sm text-(--fg-muted)" aria-hidden>{label}</span>
            {children}
        </div>
    );
}

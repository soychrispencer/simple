'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelScrollModal, PanelSwitch } from '@simple/ui/panel';
import { EVERY_DAY, ScheduleFields } from '@/components/ui/schedule-fields';
import { FieldControl } from '@/components/ui/field-control';
import { LANGUAGE_LABEL } from '@/lib/i18n';
import { restoCatalogApi, type RestoCategory, type RestoStation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** Nombre, traducciones, estación que la prepara y horario en que la ve el cliente. Se monta con `key` por categoría. */
export function CategoryModal({ locationId, category, languages, stations, onClose, onSaved, onConflict }: {
    locationId: string;
    category: RestoCategory;
    languages: Array<'en' | 'pt'>;
    stations: RestoStation[];
    onClose: () => void;
    onSaved: (category: RestoCategory) => void;
    onConflict: () => void;
}) {
    const key = useIdempotentKey('update-category');
    const [name, setName] = useState(category.name);
    const [translations, setTranslations] = useState(category.translations);
    const [stationId, setStationId] = useState(category.stationId);
    const [schedule, setSchedule] = useState(category.schedule);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (saving || !name.trim()) return;
        if (schedule && (schedule.days.length === 0 || !schedule.from || !schedule.to)) return setError('Completa los días y las horas en que se ofrece.');
        const body = { expectedVersion: category.version, stationId, schedule, name: name.trim(), translations: Object.fromEntries(Object.entries(translations).filter(([, value]) => value?.trim())) };
        setSaving(true);
        const result = await restoCatalogApi.updateCategory(locationId, category.id, body, key.keyFor(body));
        setSaving(false);
        if (result.ok) return onSaved(result.data);
        if (result.error.code === 'version_conflict') return onConflict();
        setError(result.error.message);
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (saving ? undefined : onClose())}
            title="Editar categoría"
            size="sm"
            footer={(
                <div className="flex w-full justify-end gap-2">
                    <PanelButton variant="secondary" className="h-11" onClick={onClose} disabled={saving}>Cancelar</PanelButton>
                    <PanelButton variant="primary" className="h-11 px-5" loading={saving} disabled={!name.trim()} onClick={(event) => void save(event)}>Guardar</PanelButton>
                </div>
            )}
        >
            <form onSubmit={save} className="grid gap-5" noValidate>
                <PanelField label="Nombre" required>
                    <FieldControl><input className="form-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} autoFocus /></FieldControl>
                </PanelField>
                {languages.map((language) => (
                    <PanelField key={language} label={LANGUAGE_LABEL[language]}>
                        <input className="form-input" lang={language} value={translations[language] ?? ''} onChange={(event) => setTranslations({ ...translations, [language]: event.target.value })} maxLength={80} placeholder={name} />
                    </PanelField>
                ))}
                {stations.length ? (
                    <PanelField label="La prepara">
                        <select className="form-select" value={stationId ?? ''} onChange={(event) => setStationId(event.target.value || null)}>
                            <option value="">Cocina</option>
                            {stations.map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}
                        </select>
                    </PanelField>
                ) : null}
                <div className="grid gap-3">
                    <label className="flex items-center justify-between gap-4 text-sm font-medium">
                        <span>Ofrecer solo en un horario<span className="mt-0.5 block text-[13px] font-normal text-fg-muted">Fuera de él tus clientes no la ven. El equipo siempre puede venderla.</span></span>
                        <PanelSwitch checked={schedule !== null} onChange={(on) => setSchedule(on ? { ...EVERY_DAY, from: '08:00', to: '12:00' } : null)} ariaLabel="Ofrecer solo en un horario" />
                    </label>
                    {schedule ? <ScheduleFields value={schedule} disabled={saving} onChange={setSchedule} /> : null}
                </div>
                {error ? <FormError>{error}</FormError> : null}
            </form>
        </PanelScrollModal>
    );
}

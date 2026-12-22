'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelScrollModal } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { LANGUAGE_LABEL } from '@/lib/i18n';
import { restoCatalogApi, type RestoCategory } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** Nombre de la categoría y sus traducciones. Se monta con `key` por categoría. */
export function CategoryModal({ locationId, category, languages, onClose, onSaved, onConflict }: {
    locationId: string;
    category: RestoCategory;
    languages: Array<'en' | 'pt'>;
    onClose: () => void;
    onSaved: (category: RestoCategory) => void;
    onConflict: () => void;
}) {
    const key = useIdempotentKey('update-category');
    const [name, setName] = useState(category.name);
    const [translations, setTranslations] = useState(category.translations);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (saving || !name.trim()) return;
        const body = { expectedVersion: category.version, name: name.trim(), translations: Object.fromEntries(Object.entries(translations).filter(([, value]) => value?.trim())) };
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
                {error ? <FormError>{error}</FormError> : null}
            </form>
        </PanelScrollModal>
    );
}

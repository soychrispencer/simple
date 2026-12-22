'use client';

import { useState } from 'react';
import { PanelButton, PanelField, useToast } from '@simple/ui/panel';
import { aiApi } from '@/lib/ai-api';
import { LANGUAGE_LABEL } from '@/lib/i18n';
import type { RestoProduct, RestoTranslation, RestoTranslations } from '@/lib/resto-api';

const EMPTY: RestoTranslation = { name: null, description: null, groups: {}, options: {} };

/** Traducciones de un producto ya creado. Lo que queda vacío se muestra en español. */
export function ProductTranslations({ product, assistLocationId, languages, value, disabled, onChange }: {
    product: RestoProduct;
    /** Con IA disponible, el local a cuyo tope se cargan los usos. */
    assistLocationId: string | null;
    languages: Array<'en' | 'pt'>;
    value: RestoTranslations;
    disabled: boolean;
    onChange: (value: RestoTranslations) => void;
}) {
    const { toast } = useToast();
    const [busy, setBusy] = useState(false);
    async function translate() {
        if (!assistLocationId) return;
        setBusy(true);
        const result = await aiApi.translate(assistLocationId, { language, name: product.name, description: product.description, groups: product.modifierGroups.map((group) => ({ id: group.id, name: group.name, options: group.options.map((option) => ({ id: option.id, name: option.name })) })) });
        setBusy(false);
        if (!result.ok) return toast(result.error.message, 'error');
        onChange({ ...value, [language]: result.data.translation });
        void aiApi.decide(assistLocationId, result.data.aiRunId, 'accepted');
    }
    const [picked, setPicked] = useState(languages[0]);
    const language = languages.includes(picked) ? picked : languages[0];
    const current = value[language] ?? EMPTY;
    const update = (changes: Partial<RestoTranslation>) => onChange({ ...value, [language]: { ...current, ...changes } });
    const small = (kind: 'groups' | 'options', id: string, original: string) => (
        <label key={id} className="grid grid-cols-2 items-center gap-3 text-sm">
            <span className={kind === 'groups' ? 'truncate font-medium' : 'truncate pl-3 text-fg-secondary'}>{original}</span>
            <input className="form-input h-10" lang={language} value={current[kind][id] ?? ''} maxLength={80} placeholder={original} onChange={(event) => update({ [kind]: { ...current[kind], [id]: event.target.value } })} />
        </label>
    );
    return (
        <fieldset disabled={disabled || busy} className="grid gap-5">
            {languages.length > 1 ? (
                <div className="flex gap-2" role="group" aria-label="Idioma">
                    {languages.map((item) => <button key={item} type="button" className="rt-chip" aria-pressed={item === language} onClick={() => setPicked(item)}>{LANGUAGE_LABEL[item]}</button>)}
                </div>
            ) : null}
            {assistLocationId ? <PanelButton type="button" variant="secondary" className="h-10 justify-self-start px-4" loading={busy} onClick={() => void translate()}>Traducir con IA</PanelButton> : null}
            <PanelField label={`Nombre en ${LANGUAGE_LABEL[language].toLowerCase()}`}>
                <input className="form-input" lang={language} value={current.name ?? ''} maxLength={120} placeholder={product.name} onChange={(event) => update({ name: event.target.value })} />
            </PanelField>
            <PanelField label="Descripción">
                <textarea className="form-input min-h-20 py-2.5" lang={language} rows={2} value={current.description ?? ''} maxLength={500} placeholder={product.description ?? ''} onChange={(event) => update({ description: event.target.value })} />
            </PanelField>
            {product.modifierGroups.map((group) => (
                <div key={group.id} className="grid gap-2">
                    {small('groups', group.id, group.name)}
                    {group.options.map((option) => small('options', option.id, option.name))}
                </div>
            ))}
        </fieldset>
    );
}

/** Quita lo vacío para comparar y guardar solo lo que tiene texto. */
export function cleanTranslations(value: RestoTranslations): RestoTranslations {
    const names = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).filter(([, text]) => text.trim()).map(([id, text]) => [id, text.trim()]).sort());
    return Object.fromEntries(Object.entries(value).flatMap(([language, item]) => {
        if (!item) return [];
        const clean = { name: item.name?.trim() || null, description: item.description?.trim() || null, groups: names(item.groups), options: names(item.options) };
        return clean.name || clean.description || Object.keys(clean.groups).length || Object.keys(clean.options).length ? [[language, clean]] : [];
    }));
}

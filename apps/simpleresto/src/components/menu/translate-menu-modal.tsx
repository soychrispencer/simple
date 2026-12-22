'use client';

import { useState } from 'react';
import { PanelButton, PanelNotice, PanelScrollModal, useToast } from '@simple/ui/panel';
import { aiApi, type MenuLanguage, type TranslationBatch } from '@/lib/ai-api';
import { LANGUAGE_LABEL } from '@/lib/i18n';
import type { RestoTranslation } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

/** Traduce de una vez los productos que faltan. Se revisan de a veinte antes de guardar. */
export function TranslateMenuModal({ locationId, languages, onClose, onSaved }: { locationId: string; languages: MenuLanguage[]; onClose: () => void; onSaved: () => void }) {
    const { toast } = useToast();
    const { keyFor, reset } = useIdempotentKey('apply-translations');
    const [language, setLanguage] = useState(languages[0]);
    const [batch, setBatch] = useState<TranslationBatch | null>(null);
    const [edited, setEdited] = useState(false);
    const [busy, setBusy] = useState<'read' | 'save' | null>(null);
    const [error, setError] = useState<string | null>(null);
    async function load() {
        setBusy('read');
        setError(null);
        const result = await aiApi.translateMissing(locationId, language);
        setBusy(null);
        if (!result.ok) return setError(result.error.message);
        setEdited(false);
        setBatch(result.data);
    }
    const change = (productId: string, patch: Partial<RestoTranslation>) => {
        setEdited(true);
        setBatch((current) => (current ? { ...current, items: current.items.map((item) => (item.productId === productId ? { ...item, translation: { ...item.translation, ...patch } } : item)) } : current));
    };
    async function save() {
        if (!batch?.aiRunId || busy) return;
        const input = { aiRunId: batch.aiRunId, edited, language, items: batch.items.map(({ productId, version, translation }) => ({ productId, version, translation })) };
        setBusy('save');
        setError(null);
        const result = await aiApi.applyTranslations(locationId, input, keyFor(input));
        setBusy(null);
        if (!result.ok) return setError(result.error.message);
        reset();
        toast(`${result.data.updated} ${result.data.updated === 1 ? 'producto traducido' : 'productos traducidos'}.`, 'success');
        onSaved();
        if (batch.remaining > 0) setBatch(null);
        else onClose();
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Traducir la carta" size="lg" footer={batch && batch.items.length > 0 ? <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-fg-secondary">{batch.remaining > 0 ? `Después quedan ${batch.remaining}.` : 'Con esto terminas.'}</p><PanelButton variant="primary" className="h-11 px-6" loading={busy === 'save'} onClick={() => void save()}>Guardar traducciones</PanelButton></div> : undefined}>
            <div className="grid grid-cols-1 gap-6">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {!batch ? (
                    <div className="grid justify-items-start gap-5">
                        <p className="text-sm text-fg-secondary">Traducimos los productos publicados que aún no tienen traducción. Tú los revisas antes de guardar.</p>
                        {languages.length > 1 ? <div className="flex gap-2" role="group" aria-label="Idioma">{languages.map((item) => <button key={item} type="button" className="rt-chip" aria-pressed={item === language} disabled={busy !== null} onClick={() => setLanguage(item)}>{LANGUAGE_LABEL[item]}</button>)}</div> : null}
                        <PanelButton variant="primary" className="h-11 px-5" loading={busy === 'read'} onClick={() => void load()}>{busy === 'read' ? 'Traduciendo…' : `Traducir al ${LANGUAGE_LABEL[language].toLowerCase()}`}</PanelButton>
                    </div>
                ) : batch.items.length === 0 ? <p className="text-sm text-fg-secondary">Toda tu carta publicada ya está traducida.</p> : (
                    <ul className="grid grid-cols-1 gap-6">
                        {batch.items.map((item) => (
                            <li key={item.productId} className="grid min-w-0 grid-cols-1 gap-2">
                                <p className="text-[13px] text-fg-muted">{item.name}{item.description ? ` — ${item.description}` : ''}</p>
                                <input className="form-input h-11 font-medium" lang={language} maxLength={120} disabled={busy !== null} aria-label={`Nombre de ${item.name}`} value={item.translation.name ?? ''} onChange={(event) => change(item.productId, { name: event.target.value })} />
                                {item.description ? <textarea className="form-input min-h-20 py-2.5" lang={language} rows={2} maxLength={500} disabled={busy !== null} aria-label={`Descripción de ${item.name}`} value={item.translation.description ?? ''} onChange={(event) => change(item.productId, { description: event.target.value })} /> : null}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </PanelScrollModal>
    );
}

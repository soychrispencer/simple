'use client';

import { useRef, useState, type FormEvent } from 'react';
import { IconCamera, IconSparkles } from '@tabler/icons-react';
import { PanelButton, PanelNotice, PanelScrollModal, PanelSwitch } from '@simple/ui/panel';
import { amountText, parseAmount } from '@/components/till/money-input';
import { FormSubmit } from '@/components/ui/form-submit';
import { aiApi, type MenuProposal } from '@/lib/ai-api';
import { readDocument } from '@/lib/read-document';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Item = { key: string; on: boolean; name: string; description: string | null; price: string; sizes: Array<{ name: string; amountMinor: number }>; exists: boolean };
type Category = { name: string; items: Item[] };

/** Crea la carta desde una foto o PDF: la IA propone, la persona revisa nombres y precios antes de guardar. */
export function ImportMenuModal({ locationId, currency, onClose, onImported }: { locationId: string; currency: string; onClose: () => void; onImported: (count: number) => void }) {
    const file = useRef<HTMLInputElement>(null);
    const { keyFor } = useIdempotentKey('import-menu');
    const [proposal, setProposal] = useState<MenuProposal | null>(null);
    const [categories, setCategories] = useState<Category[]>([]);
    const [publish, setPublish] = useState(true);
    const [edited, setEdited] = useState(false);
    const [busy, setBusy] = useState<'read' | 'save' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const selected = categories.flatMap((category) => category.items.filter((item) => item.on));
    const missing = selected.filter((item) => item.name.trim().length < 2 || (item.sizes.length === 0 && parseAmount(item.price, currency) === null)).length;

    async function read(picked: File | undefined) {
        if (!picked || busy) return;
        setBusy('read');
        setError(null);
        const document = await readDocument(picked);
        const result = 'error' in document ? null : await aiApi.readMenu(locationId, document);
        setBusy(null);
        if (file.current) file.current.value = '';
        if (!result || !result.ok) return setError('error' in document ? document.error : result && !result.ok ? result.error.message : 'No pudimos leer el archivo.');
        setProposal(result.data);
        setEdited(false);
        setCategories(result.data.categories.map((category, index) => ({ name: category.name, items: category.products.map((product, position) => ({ key: `${index}-${position}`, on: !product.exists, name: product.name, description: product.description, price: product.amountMinor === null ? '' : amountText(product.amountMinor, currency), sizes: product.sizes, exists: product.exists })) })));
    }
    const change = (key: string, patch: Partial<Item>) => {
        setEdited(true);
        setCategories((current) => current.map((category) => ({ ...category, items: category.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) })));
    };
    async function save(event: FormEvent) {
        event.preventDefault();
        if (!proposal || busy || missing > 0 || selected.length === 0) return;
        const input = {
            aiRunId: proposal.aiRunId, edited, publish,
            categories: categories.flatMap((category) => {
                const products = category.items.filter((item) => item.on).map((item) => ({ name: item.name.trim(), description: item.description, sizes: item.sizes, amountMinor: item.sizes.length ? Math.min(...item.sizes.map((size) => size.amountMinor)) : parseAmount(item.price, currency) as number }));
                return products.length ? [{ name: category.name.trim() || 'Otros', products }] : [];
            }),
        };
        setBusy('save');
        setError(null);
        const result = await aiApi.importMenu(locationId, input, keyFor(input));
        setBusy(null);
        if (result.ok) onImported(result.data.created);
        else setError(result.error.message);
    }
    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title="Crear la carta desde una foto"
            size="lg"
            footer={proposal ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-secondary">{missing > 0 ? `Falta el precio o el nombre en ${missing}.` : `${selected.length} ${selected.length === 1 ? 'producto' : 'productos'}`}</p>
                    <FormSubmit formId="import-menu" className="h-11 px-6" loading={busy === 'save'} disabled={busy === 'read' || selected.length === 0 || missing > 0}>Agregar a mi carta</FormSubmit>
                </div>
            ) : undefined}
        >
            <form id="import-menu" className="grid grid-cols-1 gap-6" noValidate onSubmit={save}>
                <div className="flex flex-col gap-3 rounded-2xl bg-bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                        <span className="rp-quick-icon shrink-0"><IconSparkles size={20} stroke={1.8} /></span>
                        <div><p className="text-sm font-semibold">{proposal ? 'Revisa lo que leímos' : 'Sube tu carta actual'}</p><p className="text-[13px] text-fg-secondary">{proposal ? 'La IA puede equivocarse: compara cada precio con tu carta.' : 'Una foto de frente o un PDF. No se guarda, y tú decides qué agregar.'}</p></div>
                    </div>
                    <input ref={file} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Foto o PDF de la carta" onChange={(event) => void read(event.target.files?.[0])} />
                    <PanelButton type="button" variant="secondary" className="h-10 shrink-0 px-4" loading={busy === 'read'} disabled={busy !== null} onClick={() => file.current?.click()}><IconCamera size={16} stroke={1.8} /> {busy === 'read' ? 'Leyendo…' : proposal ? 'Usar otra' : 'Elegir archivo'}</PanelButton>
                </div>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {categories.map((category, index) => (
                    <fieldset key={index} disabled={busy !== null} className="grid min-w-0 grid-cols-1 gap-3">
                        <input className="form-input h-11 font-semibold" value={category.name} maxLength={80} aria-label="Nombre de la categoría" onChange={(event) => { setEdited(true); setCategories((current) => current.map((item, position) => (position === index ? { ...item, name: event.target.value } : item))); }} />
                        <ul className="grid grid-cols-1 gap-3">
                            {category.items.map((item) => (
                                <li key={item.key} className="flex min-w-0 items-start gap-3" data-off={!item.on}>
                                    <input type="checkbox" className="rt-check mt-3 shrink-0" checked={item.on} disabled={item.exists} aria-label={`Agregar ${item.name}`} onChange={(event) => change(item.key, { on: event.target.checked })} />
                                    <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_110px] gap-2">
                                        <input className="form-input h-11" value={item.name} maxLength={120} disabled={!item.on} aria-label="Nombre" onChange={(event) => change(item.key, { name: event.target.value })} />
                                        {item.sizes.length ? <span className="self-center text-right text-[13px] text-fg-muted">{item.sizes.length} tamaños</span> : <input className="form-input h-11 text-right tabular-nums" inputMode="numeric" value={item.price} placeholder="Precio" disabled={!item.on} aria-label={`Precio de ${item.name}`} aria-invalid={item.on && parseAmount(item.price, currency) === null} onChange={(event) => change(item.key, { price: event.target.value })} />}
                                        {item.exists || item.description || item.sizes.length ? <p className="col-span-2 text-[13px] text-fg-muted">{item.exists ? 'Ya está en tu carta.' : [item.sizes.map((size) => `${size.name} $${amountText(size.amountMinor, currency)}`).join(' · '), item.description].filter(Boolean).join(' — ')}</p> : null}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </fieldset>
                ))}
                {proposal ? <div className="flex items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3.5"><div><p className="text-sm font-medium">Publicar al agregar</p><p className="text-[13px] text-fg-muted">Si lo apagas, quedan como borradores.</p></div><PanelSwitch checked={publish} onChange={setPublish} ariaLabel="Publicar al agregar" /></div> : null}
            </form>
        </PanelScrollModal>
    );
}

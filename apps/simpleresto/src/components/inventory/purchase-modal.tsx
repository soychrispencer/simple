'use client';

import { useRef, useState, type FormEvent } from 'react';
import { IconCamera, IconPlus, IconSparkles, IconTrash } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect } from '@simple/ui/panel';
import { amountText, MoneyInput, parseAmount } from '@/components/till/money-input';
import { FormSubmit } from '@/components/ui/form-submit';
import { FieldControl } from '@/components/ui/field-control';
import { inventoryApi, type InvoiceProposal, type RestoAiUsage, type RestoIngredient, type RestoUnit } from '@/lib/inventory-api';
import { readDocument } from '@/lib/read-document';
import { EXPENSE_SOURCE, type ExpenseSource } from '@/lib/finance-api';
import type { RestoLocation } from '@/lib/resto-api';
import { bestUnit, displayUnit, parseQuantity, quantityText, unitsFor } from '@/lib/units';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { QuantityInput, type QuantityDraft } from './quantity-input';

const NEW = 'new';
type Line = { key: number; ingredientId: string; name: string; unit: RestoUnit; quantity: QuantityDraft; total: string };
let nextKey = 0;
const emptyLine = (ingredient?: RestoIngredient): Line => {
    const unit = ingredient?.unit ?? 'g';
    return { key: nextKey++, ingredientId: ingredient?.id ?? NEW, name: ingredient?.name ?? '', unit, quantity: { text: '', unitId: unitsFor(unit)[0].id }, total: '' };
};

/** Ingreso de una compra, a mano o desde la foto de la factura. Lo que lee la IA se revisa antes de guardar. */
export function PurchaseModal({ location, ingredients, ai, today, onClose, onSaved }: {
    location: RestoLocation;
    ingredients: RestoIngredient[];
    ai: RestoAiUsage;
    today: string;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { keyFor } = useIdempotentKey('purchase');
    const file = useRef<HTMLInputElement>(null);
    const [supplier, setSupplier] = useState('');
    const [documentNumber, setDocumentNumber] = useState('');
    const [purchasedOn, setPurchasedOn] = useState(today);
    const [lines, setLines] = useState<Line[]>(() => [emptyLine(ingredients[0])]);
    /** Total de la factura si no es el calculado, y cómo se paga ('' = queda por pagar). */
    const [billed, setBilled] = useState<string | null>(null);
    const [paidFrom, setPaidFrom] = useState<ExpenseSource | ''>('transfer');
    const [dueOn, setDueOn] = useState('');
    const [proposal, setProposal] = useState<InvoiceProposal | null>(null);
    const [edited, setEdited] = useState(false);
    const [busy, setBusy] = useState<'read' | 'save' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [errors, setErrors] = useState<Record<string, string>>({});

    const change = (key: number, patch: Partial<Line>) => {
        setEdited(true);
        setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    };
    const total = lines.reduce((sum, line) => sum + (parseAmount(line.total, location.currency) ?? 0), 0);
    const withTax = Math.round((total * (10_000 + location.settings.taxRateBasisPoints)) / 10_000);
    const billedMinor = billed === null ? withTax : parseAmount(billed, location.currency);

    async function readFile(selected: File | undefined) {
        if (!selected || busy) return;
        setError(null);
        setBusy('read');
        const document = await readDocument(selected);
        const result = 'error' in document ? null : await inventoryApi.readInvoice(location.id, document);
        setBusy(null);
        if (file.current) file.current.value = '';
        if (!result || !result.ok) {
            setError('error' in document ? document.error : result && !result.ok ? result.error.message : 'No pudimos leer el archivo.');
            return;
        }
        const read = result.data;
        setProposal(read);
        setEdited(false);
        setSupplier(read.supplier ?? '');
        setDocumentNumber(read.documentNumber ?? '');
        setPurchasedOn(read.purchasedOn ?? today);
        setLines(read.lines.map((line) => {
            const shown = bestUnit(line.quantity, line.unit);
            return { key: nextKey++, ingredientId: line.ingredientId ?? NEW, name: line.name, unit: line.unit, quantity: { text: quantityText(line.quantity, shown), unitId: shown.id }, total: amountText(line.totalMinor, location.currency) };
        }));
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const found: Record<string, string> = {};
        const items = lines.map((line, index) => {
            const quantity = parseQuantity(line.quantity.text, displayUnit(line.quantity.unitId));
            const totalMinor = parseAmount(line.total, location.currency);
            if (line.name.trim().length < 2) found[`lines.${index}`] = 'Escribe el nombre del ingrediente.';
            else if (!quantity) found[`lines.${index}`] = 'Escribe cuánto compraste.';
            else if (totalMinor === null) found[`lines.${index}`] = 'Escribe cuánto costó.';
            return { ingredientId: line.ingredientId === NEW ? null : line.ingredientId, name: line.name.trim(), unit: line.unit, quantity: quantity ?? 0, totalMinor: totalMinor ?? 0 };
        });
        if (billedMinor === null || billedMinor < total) found['payment.totalMinor'] = 'No puede ser menor que la suma sin IVA.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        const body = { supplier: supplier.trim() || null, documentNumber: documentNumber.trim() || null, purchasedOn, lines: items, aiRunId: proposal?.aiRunId ?? null, aiEdited: edited, payment: { totalMinor: billedMinor ?? total, dueOn: paidFrom ? null : dueOn || null, paidFrom: paidFrom || null } };
        setBusy('save');
        setError(null);
        const result = await inventoryApi.purchase(location.id, body, keyFor(body));
        setBusy(null);
        if (result.ok) return onSaved();
        const fields = result.error.details?.fieldErrors ?? {};
        setErrors(Object.fromEntries(Object.entries(fields).map(([path, message]) => [path.replace(/^(lines\.\d+)\..*/, '$1'), message])));
        setError(result.error.message);
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title="Ingresar compra"
            size="lg"
            footer={(
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-secondary">Total sin IVA <strong className="ml-1 text-base text-fg tabular-nums">$ {amountText(total, location.currency)}</strong></p>
                    <FormSubmit formId="purchase-form" className="h-11 px-6" loading={busy === 'save'} disabled={busy === 'read' || lines.length === 0}>Guardar compra</FormSubmit>
                </div>
            )}
        >
            <form id="purchase-form" onSubmit={submit} noValidate className="grid gap-6">
                {ai.available ? (
                    <div className="flex flex-col gap-3 rounded-2xl bg-bg-muted p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="rp-quick-icon shrink-0"><IconSparkles size={20} stroke={1.8} /></span>
                            <div>
                                <p className="text-sm font-semibold">{proposal ? 'Revisa lo que leímos' : 'Ingrésala con una foto'}</p>
                                <p className="text-[13px] text-fg-secondary">{proposal ? 'La IA puede equivocarse: compara cantidades y montos con la factura.' : 'Leemos la factura y tú confirmas. La foto no se guarda.'}</p>
                            </div>
                        </div>
                        <input ref={file} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} aria-label="Foto o PDF de la factura" onChange={(event) => void readFile(event.target.files?.[0])} />
                        <PanelButton type="button" variant="secondary" className="h-10 shrink-0 px-4" loading={busy === 'read'} disabled={busy !== null} onClick={() => file.current?.click()}><IconCamera size={16} stroke={1.8} /> {busy === 'read' ? 'Leyendo…' : proposal ? 'Usar otra' : 'Elegir foto'}</PanelButton>
                    </div>
                ) : null}
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <div className="grid gap-5 sm:grid-cols-3">
                    <PanelField label="Proveedor"><input className="form-input" value={supplier} maxLength={120} disabled={busy !== null} onChange={(event) => { setSupplier(event.target.value); setEdited(true); }} /></PanelField>
                    <PanelField label="N.º de factura">
                        <FieldControl error={errors.documentNumber}><input className="form-input" value={documentNumber} maxLength={40} disabled={busy !== null} onChange={(event) => { setDocumentNumber(event.target.value); setEdited(true); }} aria-invalid={Boolean(errors.documentNumber)} /></FieldControl>
                    </PanelField>
                    <PanelField label="Fecha"><input type="date" className="form-input" value={purchasedOn} max={today} disabled={busy !== null} onChange={(event) => { setPurchasedOn(event.target.value); setEdited(true); }} /></PanelField>
                </div>
                <ul className="grid gap-3">
                    {lines.map((line, index) => (
                        <li key={line.key} className="grid gap-3 rounded-2xl border border-border p-4">
                            <div className="flex items-start gap-2">
                                <div className="grid min-w-0 flex-1 grid-cols-1 gap-2">
                                    <PanelSelect
                                        value={line.ingredientId}
                                        aria-label="Ingrediente"
                                        disabled={busy !== null}
                                        onChange={(event) => {
                                            const next = ingredients.find((item) => item.id === event.target.value);
                                            const unit = next?.unit ?? line.unit;
                                            change(line.key, { ingredientId: next?.id ?? NEW, name: next?.name ?? '', unit, ...(unit !== line.unit ? { quantity: { ...line.quantity, unitId: unitsFor(unit)[0].id } } : {}) });
                                        }}
                                    >
                                        <option value={NEW}>Ingrediente nuevo…</option>
                                        {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                    </PanelSelect>
                                    {line.ingredientId === NEW ? (
                                        <div className="flex gap-2">
                                            <input className="form-input min-w-0 flex-1" value={line.name} maxLength={80} placeholder="Nombre" aria-label="Nombre del ingrediente nuevo" disabled={busy !== null} onChange={(event) => change(line.key, { name: event.target.value })} />
                                            <div className="w-28 shrink-0">
                                                <PanelSelect value={line.unit} aria-label="Cómo se mide" disabled={busy !== null} onChange={(event) => change(line.key, { unit: event.target.value as RestoUnit, quantity: { ...line.quantity, unitId: unitsFor(event.target.value as RestoUnit)[0].id } })}>
                                                    <option value="g">Peso</option><option value="ml">Volumen</option><option value="unit">Unidad</option>
                                                </PanelSelect>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                                <button type="button" className="rp-icon-button shrink-0" aria-label={`Quitar ${line.name || 'línea'}`} disabled={busy !== null || lines.length === 1} onClick={() => { setEdited(true); setLines((current) => current.filter((item) => item.key !== line.key)); }}><IconTrash size={18} stroke={1.8} /></button>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div><p className="mb-1.5 text-[13px] text-fg-secondary">Cantidad</p><QuantityInput value={line.quantity} unit={line.unit} label="Cantidad comprada" disabled={busy !== null} onChange={(quantity) => change(line.key, { quantity })} /></div>
                                <div className="rt-money-compact"><p className="mb-1.5 text-[13px] text-fg-secondary">Total sin IVA</p><MoneyInput value={line.total} currency={location.currency} label="Total de la línea sin IVA" disabled={busy !== null} onChange={(value) => change(line.key, { total: value })} /></div>
                            </div>
                            {errors[`lines.${index}`] ? <FormError>{errors[`lines.${index}`]}</FormError> : null}
                        </li>
                    ))}
                </ul>
                <div className="-ml-2 -mt-3"><button type="button" className="rp-text-button" disabled={busy !== null} onClick={() => { setEdited(true); setLines((current) => [...current, emptyLine(ingredients.find((item) => !current.some((line) => line.ingredientId === item.id)))]); }}><IconPlus size={16} stroke={2} /> Agregar línea</button></div>
                <div className="grid gap-5 border-t border-border pt-6 sm:grid-cols-2">
                    <div className="rt-money-compact"><PanelField label="Total con IVA"><MoneyInput value={billed ?? (withTax > 0 ? amountText(withTax, location.currency) : '')} currency={location.currency} label="Total de la factura con IVA" invalid={Boolean(errors['payment.totalMinor'])} disabled={busy !== null} onChange={setBilled} /></PanelField>{errors['payment.totalMinor'] ? <FormError className="mt-1.5">{errors['payment.totalMinor']}</FormError> : null}</div>
                    <PanelField label="Pago"><PanelSelect value={paidFrom} disabled={busy !== null} onChange={(event) => setPaidFrom(event.target.value as ExpenseSource | '')}><option value="">Queda por pagar</option>{(Object.keys(EXPENSE_SOURCE) as ExpenseSource[]).map((id) => <option key={id} value={id}>{EXPENSE_SOURCE[id]}</option>)}</PanelSelect></PanelField>
                    {paidFrom ? null : <PanelField label="Vence"><input type="date" className="form-input" value={dueOn} disabled={busy !== null} onChange={(event) => setDueOn(event.target.value)} /></PanelField>}
                </div>
            </form>
        </PanelScrollModal>
    );
}

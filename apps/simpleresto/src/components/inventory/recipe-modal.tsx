'use client';

import { useState, type FormEvent } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { PanelNotice, PanelScrollModal, PanelSelect } from '@simple/ui/panel';
import { FormSubmit } from '@/components/ui/form-submit';
import { inventoryApi, type RestoIngredient, type RestoProductCost } from '@/lib/inventory-api';
import { bestUnit, displayUnit, parseQuantity, quantityText, unitsFor } from '@/lib/units';
import { QuantityInput, type QuantityDraft } from './quantity-input';

type Line = { key: number; ingredientId: string; optionId: string | null; quantity: QuantityDraft };
let nextKey = 0;

/** Receta de una porción: lo que siempre lleva y lo que agrega cada opción. */
export function RecipeModal({ locationId, product, ingredients, money, onClose, onSaved }: {
    locationId: string;
    product: RestoProductCost;
    ingredients: RestoIngredient[];
    money: (amountMinor: number) => string;
    onClose: () => void;
    onSaved: () => void;
}) {
    const byId = new Map(ingredients.map((item) => [item.id, item]));
    const [lines, setLines] = useState<Line[]>(() => product.items.filter((item) => byId.has(item.ingredientId)).map((item) => {
        const shown = bestUnit(item.quantity, byId.get(item.ingredientId)!.unit);
        return { key: nextKey++, ingredientId: item.ingredientId, optionId: item.optionId, quantity: { text: quantityText(item.quantity, shown), unitId: shown.id } };
    }));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const quantityOf = (line: Line) => parseQuantity(line.quantity.text, displayUnit(line.quantity.unitId));
    const base = lines.filter((line) => line.optionId === null);
    const cost = base.reduce<number | null>((sum, line) => {
        const unitCost = byId.get(line.ingredientId)?.unitCostMinor ?? null;
        return sum === null || unitCost === null ? null : sum + (quantityOf(line) ?? 0) * unitCost;
    }, 0);
    const margin = cost === null || base.length === 0 || !product.netPriceMinor ? null : Math.round(((product.netPriceMinor - cost) / product.netPriceMinor) * 100);

    const change = (key: number, patch: Partial<Line>) => setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    function add(optionId: string | null) {
        const used = new Set(lines.filter((line) => line.optionId === optionId).map((line) => line.ingredientId));
        const next = ingredients.find((item) => !used.has(item.id));
        if (!next) return;
        const units = unitsFor(next.unit);
        setLines((current) => [...current, { key: nextKey++, ingredientId: next.id, optionId, quantity: { text: '', unitId: (units[1] ?? units[0]).id } }]);
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const wrong = lines.find((line) => !quantityOf(line));
        if (wrong) return setError(`Escribe cuánto lleva de ${byId.get(wrong.ingredientId)?.name}.`);
        if (new Set(lines.map((line) => `${line.optionId}:${line.ingredientId}`)).size !== lines.length) return setError('Hay un ingrediente repetido. Déjalo en una sola línea.');
        setBusy(true);
        setError(null);
        const result = await inventoryApi.setRecipe(locationId, product.productId, lines.map((line) => ({ ingredientId: line.ingredientId, optionId: line.optionId, quantity: quantityOf(line) as number })));
        setBusy(false);
        if (result.ok) onSaved();
        else setError(result.error.message);
    }

    const section = (optionId: string | null, title: string, hint: string | null) => (
        <section key={optionId ?? 'base'} className="grid gap-3">
            <div>
                <h3 className="text-sm font-semibold">{title}</h3>
                {hint ? <p className="text-[13px] text-fg-muted">{hint}</p> : null}
            </div>
            {lines.filter((line) => line.optionId === optionId).map((line) => {
                const ingredient = byId.get(line.ingredientId)!;
                return (
                    <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_200px_40px]">
                        <PanelSelect
                            value={line.ingredientId}
                            aria-label="Ingrediente"
                            disabled={busy}
                            onChange={(event) => {
                                const next = byId.get(event.target.value)!;
                                change(line.key, { ingredientId: next.id, ...(next.unit !== ingredient.unit ? { quantity: { text: line.quantity.text, unitId: (unitsFor(next.unit)[1] ?? unitsFor(next.unit)[0]).id } } : {}) });
                            }}
                        >
                            {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </PanelSelect>
                        <button type="button" className="rp-icon-button sm:order-last" aria-label={`Quitar ${ingredient.name}`} disabled={busy} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}><IconTrash size={18} stroke={1.8} /></button>
                        <div className="col-span-2 sm:col-span-1">
                            <QuantityInput value={line.quantity} unit={ingredient.unit} label={`Cantidad de ${ingredient.name}`} disabled={busy} onChange={(quantity) => change(line.key, { quantity })} />
                        </div>
                    </div>
                );
            })}
            <div className="-ml-2"><button type="button" className="rp-text-button" disabled={busy} onClick={() => add(optionId)}><IconPlus size={16} stroke={2} /> Agregar ingrediente</button></div>
        </section>
    );

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title={`Receta · ${product.name}`}
            size="lg"
            footer={(
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-secondary tabular-nums">{base.length === 0 ? 'Sin ingredientes' : base.some((line) => !quantityOf(line)) ? 'Completa las cantidades' : cost === null ? 'Falta el costo de algún ingrediente' : <>Costo <strong className="text-fg">{money(Math.round(cost))}</strong>{margin === null ? '' : ` · margen ${margin}%`}</>}</p>
                    <FormSubmit formId="recipe-form" className="h-11 px-6" loading={busy}>Guardar receta</FormSubmit>
                </div>
            )}
        >
            <form id="recipe-form" onSubmit={submit} noValidate className="grid gap-7">
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {section(null, 'Una porción lleva', null)}
                {product.options.map((option) => section(option.id, `Con “${option.name}”`, `${option.group} · se suma solo si el cliente lo elige`))}
            </form>
        </PanelScrollModal>
    );
}

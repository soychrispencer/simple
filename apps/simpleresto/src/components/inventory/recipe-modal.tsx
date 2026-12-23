'use client';

import { useState, type FormEvent } from 'react';
import { PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { FormSubmit } from '@/components/ui/form-submit';
import { inventoryApi, type RestoIngredient, type RestoProductCost } from '@/lib/inventory-api';
import { IngredientLines, lineQuantity as quantityOf, linesProblem, toLine, type IngredientLine } from './ingredient-lines';

type Line = IngredientLine & { optionId: string | null };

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
    const [lines, setLines] = useState<Line[]>(() => product.items.filter((item) => byId.has(item.ingredientId)).map((item) => ({ ...toLine(byId.get(item.ingredientId)!, item.quantity), optionId: item.optionId })));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const base = lines.filter((line) => line.optionId === null);
    const cost = base.reduce<number | null>((sum, line) => {
        const unitCost = byId.get(line.ingredientId)?.unitCostMinor ?? null;
        return sum === null || unitCost === null ? null : sum + (quantityOf(line) ?? 0) * unitCost;
    }, 0);
    const margin = cost === null || base.length === 0 || !product.netPriceMinor ? null : Math.round(((product.netPriceMinor - cost) / product.netPriceMinor) * 100);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const problem = [null, ...product.options.map((option) => option.id)].map((id) => linesProblem(lines.filter((line) => line.optionId === id), ingredients)).find(Boolean);
        if (problem) return setError(problem);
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
            <IngredientLines
                lines={lines.filter((line) => line.optionId === optionId)}
                ingredients={ingredients}
                disabled={busy}
                onChange={(own) => setLines((current) => [...current.filter((line) => line.optionId !== optionId), ...own.map((line) => ({ ...line, optionId }))])}
            />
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

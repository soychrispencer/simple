'use client';

import { IconPlus, IconTrash } from '@tabler/icons-react';
import { PanelSelect } from '@simple/ui/panel';
import type { RestoIngredient } from '@/lib/inventory-api';
import { bestUnit, displayUnit, formatQuantity, parseQuantity, quantityText, unitsFor } from '@/lib/units';
import { QuantityInput, type QuantityDraft } from './quantity-input';

export type IngredientLine = { key: number; ingredientId: string; quantity: QuantityDraft };
let nextKey = 0;

const smallUnit = (item: RestoIngredient) => (unitsFor(item.unit)[1] ?? unitsFor(item.unit)[0]).id;
export function toLine(ingredient: RestoIngredient, quantity: number): IngredientLine {
    const shown = bestUnit(quantity, ingredient.unit);
    return { key: nextKey++, ingredientId: ingredient.id, quantity: { text: quantityText(quantity, shown), unitId: shown.id } };
}
export const lineQuantity = (line: IngredientLine) => parseQuantity(line.quantity.text, displayUnit(line.quantity.unitId));

/** Qué falta corregir en las líneas; null = están bien. */
export function linesProblem(lines: IngredientLine[], ingredients: RestoIngredient[]): string | null {
    const wrong = lines.find((line) => !lineQuantity(line));
    if (wrong) return `Escribe la cantidad de ${ingredients.find((item) => item.id === wrong.ingredientId)?.name}.`;
    if (new Set(lines.map((line) => line.ingredientId)).size !== lines.length) return 'Hay un ingrediente repetido. Déjalo en una sola línea.';
    return null;
}

/** Ingredientes con su cantidad. Lo comparten las recetas, las preparaciones y los traslados. */
export function IngredientLines({ lines, ingredients, disabled, showStock = false, onChange }: {
    lines: IngredientLine[];
    ingredients: RestoIngredient[];
    disabled: boolean;
    showStock?: boolean;
    onChange: (lines: IngredientLine[]) => void;
}) {
    const byId = new Map(ingredients.map((item) => [item.id, item]));
    const change = (key: number, patch: Partial<IngredientLine>) => onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    const next = ingredients.find((item) => !lines.some((line) => line.ingredientId === item.id));
    return (
        <>
            {lines.map((line) => {
                const ingredient = byId.get(line.ingredientId);
                if (!ingredient) return null;
                const over = showStock && (lineQuantity(line) ?? 0) > ingredient.onHand;
                return (
                    <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_40px] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_200px_40px]">
                        <PanelSelect
                            value={line.ingredientId}
                            aria-label="Ingrediente"
                            disabled={disabled}
                            onChange={(event) => {
                                const chosen = byId.get(event.target.value)!;
                                change(line.key, { ingredientId: chosen.id, ...(chosen.unit !== ingredient.unit ? { quantity: { text: line.quantity.text, unitId: smallUnit(chosen) } } : {}) });
                            }}
                        >
                            {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </PanelSelect>
                        <button type="button" className="rp-icon-button sm:order-last" aria-label={`Quitar ${ingredient.name}`} disabled={disabled} onClick={() => onChange(lines.filter((item) => item.key !== line.key))}><IconTrash size={18} stroke={1.8} /></button>
                        <div className="col-span-2 sm:col-span-1">
                            <QuantityInput value={line.quantity} unit={ingredient.unit} label={`Cantidad de ${ingredient.name}`} disabled={disabled} onChange={(quantity) => change(line.key, { quantity })} />
                        </div>
                        {showStock ? <p className={`col-span-full -mt-1 sm:order-last text-[13px] tabular-nums ${over ? 'font-medium text-fg' : 'text-fg-muted'}`}>{over ? `Según el registro solo hay ${formatQuantity(ingredient.onHand, ingredient.unit)}` : `Hay ${formatQuantity(ingredient.onHand, ingredient.unit)}`}</p> : null}
                    </div>
                );
            })}
            {next ? <div className="-ml-2"><button type="button" className="rp-text-button" disabled={disabled} onClick={() => onChange([...lines, { key: nextKey++, ingredientId: next.id, quantity: { text: '', unitId: smallUnit(next) } }])}><IconPlus size={16} stroke={2} /> Agregar ingrediente</button></div> : null}
        </>
    );
}

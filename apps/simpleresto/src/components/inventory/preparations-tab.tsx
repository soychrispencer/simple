'use client';

import { useState, type FormEvent } from 'react';
import { IconChefHat, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, usePanelConfirm, useToast } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { FormSubmit } from '@/components/ui/form-submit';
import { RowMenu } from '@/components/ui/row-menu';
import { inventoryApi, type RestoIngredient, type RestoInventory, type RestoUnit } from '@/lib/inventory-api';
import type { RestoLocation } from '@/lib/resto-api';
import { bestUnit, displayUnit, formatQuantity, parseNumber, parseQuantity, PRICE_UNIT, quantityText, UNIT_KIND, unitsFor } from '@/lib/units';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { IngredientLines, lineQuantity, linesProblem, toLine, type IngredientLine } from './ingredient-lines';
import { QuantityInput, type QuantityDraft } from './quantity-input';

type Preparation = RestoIngredient & { preparation: NonNullable<RestoIngredient['preparation']> };
type Action = { kind: 'edit'; item: Preparation | null } | { kind: 'produce'; item: Preparation };

/** Lo que se cocina antes de servir: salsas, masas, caldos. */
export function PreparationsTab({ location, inventory, canManage, money, onChanged }: {
    location: RestoLocation;
    inventory: RestoInventory;
    canManage: boolean;
    money: (amountMinor: number) => string;
    onChanged: () => Promise<void>;
}) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const [action, setAction] = useState<Action | null>(null);
    const { ingredients, canSeeCosts } = inventory;
    const items = ingredients.filter((item): item is Preparation => item.preparation !== null);
    const names = new Map(ingredients.map((item) => [item.id, item.name.toLocaleLowerCase('es')]));
    const done = (message: string) => {
        setAction(null);
        toast(message, 'success');
        void onChanged();
    };

    async function clear(item: Preparation) {
        if (!await confirm({ title: `¿Quitar la receta de ${item.name}?`, message: 'Vuelve a ser un ingrediente que se compra. Sus existencias se conservan.', confirmLabel: 'Quitar receta', tone: 'danger' })) return;
        const result = await inventoryApi.setPreparation(location.id, item.id, { yieldQuantity: 1, items: [] });
        if (result.ok) done('Receta quitada.');
        else toast(result.error.message, 'error');
    }

    return (
        <>
            {items.length === 0 ? (
                <div className="rp-empty-hero mt-8 grid justify-items-center gap-2 px-6 py-14 text-center">
                    <span className="rp-empty-icon"><IconChefHat size={26} stroke={1.6} /></span>
                    <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">Lo que haces antes de servir</h2>
                    <p className="max-w-md text-[15px] text-fg-secondary">Guarda la receta de tus salsas, masas y caldos. Al prepararlos se descuentan sus ingredientes y sabes cuánto cuestan.</p>
                    {canManage ? <PanelButton variant="primary" className="mt-4 h-11 px-5" disabled={ingredients.length === 0} onClick={() => setAction({ kind: 'edit', item: null })}><IconPlus size={18} stroke={2} /> Nueva preparación</PanelButton> : null}
                    {canManage && ingredients.length === 0 ? <p className="text-sm text-fg-muted">Primero agrega ingredientes en Existencias.</p> : null}
                </div>
            ) : (
                <>
                    <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-fg-secondary">Al preparar se descuentan los ingredientes y suma lo que rindió.</p>
                        {canManage ? <PanelButton variant="secondary" className="h-11 px-4" onClick={() => setAction({ kind: 'edit', item: null })}><IconPlus size={18} stroke={2} /> Preparación</PanelButton> : null}
                    </div>
                    <ul className="rp-surface rp-list mt-4">
                        {items.map((item) => (
                            <li key={item.id} className="rp-row flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
                                <div className="min-w-0 flex-1 basis-48">
                                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="truncate">{item.name}</span>{item.level === 'ok' ? null : <span className="ro-status" data-tone={item.level === 'out' ? 'danger' : 'accent'}>{item.level === 'out' ? 'Hay que hacer' : 'Queda poco'}</span>}</p>
                                    <p className="truncate text-[13px] text-fg-muted">Lleva {item.preparation.items.map((part) => names.get(part.ingredientId)).filter(Boolean).join(', ')}</p>
                                </div>
                                <div className="shrink-0 text-right tabular-nums">
                                    <p className="text-sm font-semibold">{formatQuantity(item.onHand, item.unit)}</p>
                                    {canSeeCosts ? <p className="text-[13px] text-fg-muted">{item.unitCostMinor === null ? 'Sin costo' : `${money(Math.round(item.unitCostMinor * PRICE_UNIT[item.unit].factor))} / ${PRICE_UNIT[item.unit].label}`}</p> : null}
                                </div>
                                <div className="flex items-center gap-1">
                                    <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setAction({ kind: 'produce', item })}>Preparar</PanelButton>
                                    {canManage ? (
                                        <RowMenu
                                            label={`Acciones de ${item.name}`}
                                            items={[
                                                { label: 'Editar receta', icon: <IconPencil size={16} stroke={1.8} />, onSelect: () => setAction({ kind: 'edit', item }) },
                                                { label: 'Quitar receta', icon: <IconTrash size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void clear(item) },
                                            ]}
                                        />
                                    ) : null}
                                </div>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {action?.kind === 'edit' ? <PreparationModal location={location} item={action.item} ingredients={ingredients} money={money} onClose={() => setAction(null)} onSaved={() => done('Receta guardada.')} /> : null}
            {action?.kind === 'produce' ? <ProduceModal locationId={location.id} item={action.item} ingredients={ingredients} onClose={() => setAction(null)} onSaved={() => done(`${action.item.name}: existencias actualizadas.`)} /> : null}
        </>
    );
}

function PreparationModal({ location, item, ingredients, money, onClose, onSaved }: {
    location: RestoLocation;
    item: Preparation | null;
    ingredients: RestoIngredient[];
    money: (amountMinor: number) => string;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { keyFor } = useIdempotentKey('create-preparation');
    const [name, setName] = useState('');
    const [unit, setUnit] = useState<RestoUnit>(item?.unit ?? 'g');
    const [yields, setYields] = useState<QuantityDraft>(() => {
        const shown = item ? bestUnit(item.preparation.yieldQuantity, item.unit) : unitsFor('g')[0];
        return { text: item ? quantityText(item.preparation.yieldQuantity, shown) : '', unitId: shown.id };
    });
    const [lines, setLines] = useState<IngredientLine[]>(() => (item?.preparation.items ?? []).flatMap((part) => {
        const ingredient = ingredients.find((entry) => entry.id === part.ingredientId);
        return ingredient ? [toLine(ingredient, part.quantity)] : [];
    }));
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const options = ingredients.filter((entry) => entry.id !== item?.id);
    const yieldQuantity = parseQuantity(yields.text, displayUnit(yields.unitId));
    const cost = lines.reduce<number | null>((sum, line) => {
        const unitCost = options.find((entry) => entry.id === line.ingredientId)?.unitCostMinor ?? null;
        return sum === null || unitCost === null ? null : sum + (lineQuantity(line) ?? 0) * unitCost;
    }, 0);

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const found: Record<string, string> = {};
        if (!item && name.trim().length < 2) found.name = 'Escribe el nombre.';
        if (!yieldQuantity) found.yieldQuantity = 'Escribe cuánto rinde.';
        const problem = lines.length === 0 ? 'Agrega al menos un ingrediente.' : linesProblem(lines, options);
        if (problem) found.form = problem;
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        setBusy(true);
        let id = item?.id;
        if (!id) {
            const body = { name: name.trim(), unit, onHand: 0, minimum: 0, unitCostMinor: null };
            // La misma clave al reintentar: si falla la receta, no crea la preparación dos veces.
            const created = await inventoryApi.createIngredient(location.id, body, keyFor(body));
            if (!created.ok) {
                setBusy(false);
                return setErrors(created.error.details?.fieldErrors ?? { form: created.error.message });
            }
            id = created.data.id;
        }
        const result = await inventoryApi.setPreparation(location.id, id, { yieldQuantity: yieldQuantity as number, items: lines.map((line) => ({ ingredientId: line.ingredientId, quantity: lineQuantity(line) as number })) });
        setBusy(false);
        if (result.ok) onSaved();
        else setErrors({ form: result.error.message });
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title={item ? `Receta · ${item.name}` : 'Nueva preparación'}
            size="lg"
            footer={(
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-secondary tabular-nums">{lines.length === 0 || !yieldQuantity ? 'Sin costo todavía' : cost === null ? 'Falta el costo de algún ingrediente' : <>Cuesta <strong className="text-fg">{money(Math.round((cost / yieldQuantity) * PRICE_UNIT[unit].factor))}</strong> por {PRICE_UNIT[unit].label}</>}</p>
                    <FormSubmit formId="preparation-form" className="h-11 px-6" loading={busy}>Guardar receta</FormSubmit>
                </div>
            )}
        >
            <form id="preparation-form" onSubmit={submit} noValidate className="grid gap-6">
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                {item ? null : (
                    <>
                        <PanelField label="Nombre" required>
                            <FieldControl error={errors.name}>
                                <input className="form-input" value={name} maxLength={80} autoFocus placeholder="Ej.: Salsa de tomate" disabled={busy} aria-invalid={Boolean(errors.name)} onChange={(event) => setName(event.target.value)} />
                            </FieldControl>
                        </PanelField>
                        <div>
                            <p className="mb-2 text-sm font-medium">¿Cómo la mides?</p>
                            <div className="ro-segment" role="tablist" aria-label="Cómo se mide">
                                {(Object.keys(UNIT_KIND) as RestoUnit[]).map((id) => <button key={id} type="button" role="tab" aria-selected={unit === id} disabled={busy} onClick={() => { setUnit(id); setYields({ ...yields, unitId: unitsFor(id)[0].id }); }}>{UNIT_KIND[id]}</button>)}
                            </div>
                        </div>
                    </>
                )}
                <section className="grid gap-3">
                    <h3 className="text-sm font-semibold">Lleva</h3>
                    <IngredientLines lines={lines} ingredients={options} disabled={busy} onChange={setLines} />
                </section>
                <div className="sm:max-w-xs">
                    <p className="mb-2 text-sm font-medium">Con eso salen</p>
                    <QuantityInput value={yields} unit={unit} label="Rendimiento" invalid={Boolean(errors.yieldQuantity)} disabled={busy} onChange={setYields} />
                    {errors.yieldQuantity ? <FormError className="mt-1.5">{errors.yieldQuantity}</FormError> : null}
                </div>
            </form>
        </PanelScrollModal>
    );
}

function ProduceModal({ locationId, item, ingredients, onClose, onSaved }: { locationId: string; item: Preparation; ingredients: RestoIngredient[]; onClose: () => void; onSaved: () => void }) {
    const { keyFor } = useIdempotentKey('produce');
    const expected = (times: number): QuantityDraft => {
        const total = item.preparation.yieldQuantity * times;
        const shown = bestUnit(total, item.unit);
        return { text: quantityText(total, shown), unitId: shown.id };
    };
    const [times, setTimes] = useState('1');
    const [produced, setProduced] = useState<QuantityDraft>(() => expected(1));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const batches = parseNumber(times);
    const needs = item.preparation.items.flatMap((part) => {
        const ingredient = ingredients.find((entry) => entry.id === part.ingredientId);
        return ingredient ? [{ ingredient, quantity: part.quantity * (batches ?? 0) }] : [];
    });

    function changeTimes(text: string) {
        const clean = text.replace(/[^\d.,]/g, '');
        setTimes(clean);
        const value = parseNumber(clean);
        if (value) setProduced(expected(value));
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const amount = parseQuantity(produced.text, displayUnit(produced.unitId));
        if (!batches) return setError('Escribe cuántas veces hiciste la receta.');
        if (!amount) return setError('Escribe cuánto salió.');
        setBusy(true);
        setError(null);
        const body = { batches, produced: amount };
        const result = await inventoryApi.produce(locationId, item.id, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSaved();
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={`Preparar ${item.name}`} size="sm">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-4">
                    <label className="block"><span className="mb-2 block text-sm font-medium">Veces la receta</span><input className="form-input tabular-nums" inputMode="decimal" autoComplete="off" autoFocus maxLength={8} value={times} disabled={busy} onChange={(event) => changeTimes(event.target.value)} /></label>
                    <div><p className="mb-2 text-sm font-medium">Salieron</p><QuantityInput value={produced} unit={item.unit} label="Cantidad que salió" disabled={busy} onChange={setProduced} /></div>
                </div>
                <div>
                    <p className="mb-1 text-sm font-medium">Se descuenta</p>
                    <ul className="rp-settings-list grid">
                        {needs.map(({ ingredient, quantity }) => (
                            <li key={ingredient.id} className="flex items-center justify-between gap-4">
                                <span className="min-w-0"><span className="block truncate text-sm">{ingredient.name}</span>{quantity > ingredient.onHand ? <span className="block text-[13px] font-medium">Según el registro hay {formatQuantity(ingredient.onHand, ingredient.unit)}</span> : null}</span>
                                <span className="shrink-0 text-sm font-semibold tabular-nums">{formatQuantity(quantity, ingredient.unit)}</span>
                            </li>
                        ))}
                    </ul>
                </div>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Listo, está hecho</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

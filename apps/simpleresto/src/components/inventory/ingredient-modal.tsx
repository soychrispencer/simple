'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { amountText, MoneyInput, parseAmount } from '@/components/till/money-input';
import { FieldControl } from '@/components/ui/field-control';
import { inventoryApi, type RestoIngredient, type RestoUnit } from '@/lib/inventory-api';
import type { RestoLocation } from '@/lib/resto-api';
import { bestUnit, displayUnit, parseQuantity, PRICE_UNIT, quantityText, UNIT_KIND, unitsFor } from '@/lib/units';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { QuantityInput, type QuantityDraft } from './quantity-input';

const draftOf = (quantity: number, unit: RestoUnit): QuantityDraft => {
    const shown = bestUnit(quantity, unit);
    return { text: quantity ? quantityText(quantity, shown) : '', unitId: shown.id };
};

/** Crear o editar un ingrediente. La existencia se corrige con un conteo, no aquí. */
export function IngredientModal({ location, ingredient, canSeeCosts, onClose, onSaved }: {
    location: RestoLocation;
    ingredient: RestoIngredient | null;
    canSeeCosts: boolean;
    onClose: () => void;
    onSaved: () => void;
}) {
    const { keyFor } = useIdempotentKey('create-ingredient');
    const [name, setName] = useState(ingredient?.name ?? '');
    const [unit, setUnit] = useState<RestoUnit>(ingredient?.unit ?? 'g');
    const [onHand, setOnHand] = useState<QuantityDraft>({ text: '', unitId: unitsFor(unit)[0].id });
    const [minimum, setMinimum] = useState<QuantityDraft>(ingredient ? draftOf(ingredient.minimum, ingredient.unit) : { text: '', unitId: unitsFor(unit)[0].id });
    const [cost, setCost] = useState(ingredient?.unitCostMinor ? amountText(Math.round(ingredient.unitCostMinor * PRICE_UNIT[ingredient.unit].factor), location.currency) : '');
    const initialCost = useState(cost)[0];
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    function changeUnit(next: RestoUnit) {
        setUnit(next);
        setOnHand({ ...onHand, unitId: unitsFor(next)[0].id });
        setMinimum({ ...minimum, unitId: unitsFor(next)[0].id });
    }

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const found: Record<string, string> = {};
        const stock = onHand.text ? parseQuantity(onHand.text, displayUnit(onHand.unitId)) : 0;
        const low = minimum.text ? parseQuantity(minimum.text, displayUnit(minimum.unitId)) : 0;
        if (name.trim().length < 2) found.name = 'Escribe el nombre.';
        if (stock === null) found.onHand = 'Revisa la cantidad.';
        if (low === null) found.minimum = 'Revisa la cantidad.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        const amount = parseAmount(cost, location.currency);
        const unitCostMinor = amount === null ? null : amount / PRICE_UNIT[unit].factor;
        setBusy(true);
        const body = { name: name.trim(), unit, onHand: stock as number, minimum: low as number, unitCostMinor };
        // El costo se muestra redondeado: si nadie lo tocó, no se reenvía para no perder precisión.
        const result = ingredient
            ? await inventoryApi.updateIngredient(location.id, ingredient.id, { name: body.name, minimum: body.minimum, ...(canSeeCosts && cost !== initialCost ? { unitCostMinor } : {}) })
            : await inventoryApi.createIngredient(location.id, body, keyFor(body));
        setBusy(false);
        if (!result.ok) {
            setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
            return;
        }
        onSaved();
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={ingredient ? 'Editar ingrediente' : 'Nuevo ingrediente'} size="md">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <PanelField label="Nombre" required>
                    <FieldControl error={errors.name}>
                        <input className="form-input" value={name} maxLength={80} autoFocus placeholder="Ej.: Harina" disabled={busy} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(errors.name)} />
                    </FieldControl>
                </PanelField>
                {ingredient ? null : (
                    <div>
                        <p className="mb-2 text-sm font-medium">¿Cómo lo mides?</p>
                        <div className="ro-segment" role="tablist" aria-label="Cómo se mide">
                            {(Object.keys(UNIT_KIND) as RestoUnit[]).map((id) => <button key={id} type="button" role="tab" aria-selected={unit === id} disabled={busy} onClick={() => changeUnit(id)}>{UNIT_KIND[id]}</button>)}
                        </div>
                    </div>
                )}
                <div className="grid gap-5 sm:grid-cols-2">
                    {ingredient ? null : (
                        <div>
                            <p className="mb-2 text-sm font-medium">¿Cuánto tienes hoy?</p>
                            <QuantityInput value={onHand} unit={unit} label="Cantidad actual" invalid={Boolean(errors.onHand)} disabled={busy} onChange={setOnHand} />
                            {errors.onHand ? <FormError className="mt-1.5">{errors.onHand}</FormError> : null}
                        </div>
                    )}
                    <div>
                        <p className="mb-2 text-sm font-medium">Avisar cuando queden menos de</p>
                        <QuantityInput value={minimum} unit={unit} label="Mínimo" invalid={Boolean(errors.minimum)} disabled={busy} onChange={setMinimum} />
                        {errors.minimum ? <FormError className="mt-1.5">{errors.minimum}</FormError> : null}
                    </div>
                </div>
                {canSeeCosts ? (
                    <div>
                        <p className="mb-2 text-sm font-medium">Costo por {PRICE_UNIT[unit].label}, sin IVA (opcional)</p>
                        <MoneyInput value={cost} currency={location.currency} onChange={setCost} label={`Costo por ${PRICE_UNIT[unit].label}`} disabled={busy} />
                        <p className="mt-1.5 text-[13px] text-fg-muted">Se actualiza solo cada vez que ingresas una compra.</p>
                    </div>
                ) : null}
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>{ingredient ? 'Guardar' : 'Agregar ingrediente'}</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

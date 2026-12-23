'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, SkeletonList } from '@simple/ui/panel';
import { FormSubmit } from '@/components/ui/form-submit';
import { FieldControl } from '@/components/ui/field-control';
import { inventoryApi, type RestoIngredient, type RestoStockMovement } from '@/lib/inventory-api';
import { bestUnit, displayUnit, formatQuantity, parseQuantity, quantityText, unitsFor } from '@/lib/units';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { QuantityInput, type QuantityDraft } from './quantity-input';

const REASONS = ['Se venció', 'Se quemó', 'Se cayó', 'Consumo del equipo'];

/** Merma: lo que se botó o no se vendió. */
export function WasteModal({ locationId, ingredient, onClose, onSaved }: { locationId: string; ingredient: RestoIngredient; onClose: () => void; onSaved: () => void }) {
    const { keyFor } = useIdempotentKey('waste');
    const [quantity, setQuantity] = useState<QuantityDraft>({ text: '', unitId: (unitsFor(ingredient.unit)[1] ?? unitsFor(ingredient.unit)[0]).id });
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const amount = parseQuantity(quantity.text, displayUnit(quantity.unitId));
        const found: Record<string, string> = {};
        if (!amount) found.quantity = 'Escribe cuánto se perdió.';
        if (reason.trim().length < 2) found.reason = 'Elige o escribe el motivo.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        setBusy(true);
        const body = { ingredientId: ingredient.id, quantity: amount as number, reason: reason.trim() };
        const result = await inventoryApi.waste(locationId, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSaved();
        else setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={`Merma · ${ingredient.name}`} size="sm">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <div>
                    <p className="mb-2 text-sm font-medium">¿Cuánto se perdió?</p>
                    <QuantityInput value={quantity} unit={ingredient.unit} label="Cantidad perdida" autoFocus invalid={Boolean(errors.quantity)} disabled={busy} onChange={setQuantity} />
                    {errors.quantity ? <FormError className="mt-1.5">{errors.quantity}</FormError> : null}
                </div>
                <PanelField label="Motivo">
                    <FieldControl error={errors.reason}>
                        <input className="form-input" value={reason} maxLength={120} disabled={busy} onChange={(event) => setReason(event.target.value)} aria-invalid={Boolean(errors.reason)} />
                    </FieldControl>
                </PanelField>
                <div className="-mt-2 flex flex-wrap gap-2">
                    {REASONS.map((item) => <button key={item} type="button" className="rt-chip" aria-pressed={reason === item} disabled={busy} onClick={() => setReason(item)}>{item}</button>)}
                </div>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Registrar merma</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

/** Conteo físico. Solo se guarda lo que se contó: lo que queda en blanco no cambia. */
export function CountModal({ locationId, ingredients, onClose, onSaved }: { locationId: string; ingredients: RestoIngredient[]; onClose: () => void; onSaved: (adjusted: number) => void }) {
    const { keyFor } = useIdempotentKey('count');
    const [drafts, setDrafts] = useState<Record<string, QuantityDraft>>({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const draftOf = (item: RestoIngredient) => drafts[item.id] ?? { text: '', unitId: bestUnit(item.onHand, item.unit).id };
    const counted = ingredients.filter((item) => draftOf(item).text !== '');

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const items = counted.map((item) => ({ item, counted: parseQuantity(draftOf(item).text, displayUnit(draftOf(item).unitId)) }));
        const wrong = items.find((entry) => entry.counted === null);
        if (wrong) return setError(`Revisa la cantidad de ${wrong.item.name}.`);
        setBusy(true);
        setError(null);
        const body = items.map((entry) => ({ ingredientId: entry.item.id, counted: entry.counted as number }));
        const result = await inventoryApi.count(locationId, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSaved(result.data.adjusted);
        else setError(result.error.message);
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title="Contar inventario"
            size="md"
            footer={<FormSubmit formId="count-form" className="h-12 w-full" loading={busy} disabled={counted.length === 0}>{counted.length === 0 ? 'Anota lo que contaste' : counted.length === 1 ? 'Guardar 1 ingrediente' : `Guardar ${counted.length} ingredientes`}</FormSubmit>}
        >
            <form id="count-form" onSubmit={submit} noValidate>
                <p className="mb-4 text-sm text-fg-secondary">Anota lo que hay de verdad. Lo que dejes en blanco no cambia.</p>
                {error ? <PanelNotice tone="error" className="mb-4">{error}</PanelNotice> : null}
                <ul className="rp-settings-list grid">
                    {ingredients.map((item) => (
                        <li key={item.id} className="grid items-center gap-2 sm:grid-cols-[minmax(0,1fr)_200px]">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-semibold">{item.name}</p>
                                <p className="text-[13px] text-fg-muted tabular-nums">Registrado: {formatQuantity(item.onHand, item.unit)}</p>
                            </div>
                            <QuantityInput value={draftOf(item)} unit={item.unit} label={`Contado de ${item.name}`} disabled={busy} onChange={(value) => setDrafts((current) => ({ ...current, [item.id]: value }))} />
                        </li>
                    ))}
                </ul>
            </form>
        </PanelScrollModal>
    );
}

const KIND: Record<RestoStockMovement['kind'], string> = { sale: 'Venta', sale_reversal: 'Pedido anulado', purchase: 'Compra', waste: 'Merma', count: 'Conteo', production: 'Preparación', transfer_out: 'Traslado', transfer_in: 'Traslado' };

/** De dónde sale la cantidad actual, movimiento por movimiento. */
export function MovementsModal({ locationId, timezone, ingredient, onClose }: { locationId: string; timezone: string; ingredient: RestoIngredient; onClose: () => void }) {
    const [movements, setMovements] = useState<RestoStockMovement[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let cancelled = false;
        void inventoryApi.movements(locationId, ingredient.id).then((result) => {
            if (cancelled) return;
            if (result.ok) setMovements(result.data);
            else setError(result.error.message);
        });
        return () => {
            cancelled = true;
        };
    }, [ingredient.id, locationId]);
    const date = useMemo(() => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }), [timezone]);

    return (
        <PanelScrollModal open onClose={onClose} title={`Movimientos · ${ingredient.name}`} size="md">
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : !movements ? <SkeletonList /> : movements.length === 0 ? (
                <p className="py-8 text-center text-sm text-fg-muted">Todavía no hay movimientos.</p>
            ) : (
                <ul className="rp-settings-list grid">
                    {movements.map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-4">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{KIND[item.kind]}{item.orderNumber ? ` · Pedido #${item.orderNumber}` : item.supplier ? ` · ${item.supplier}` : item.reason ? ` · ${item.reason}` : ''}</p>
                                <p className="text-[13px] text-fg-muted">{date.format(new Date(item.createdAt))}{item.by ? ` · ${item.by}` : ''}</p>
                            </div>
                            <div className="shrink-0 text-right tabular-nums">
                                <p className="text-sm font-semibold">{item.quantity > 0 ? '+' : '−'}{formatQuantity(Math.abs(item.quantity), ingredient.unit)}</p>
                                <p className="text-[13px] text-fg-muted">Quedan {formatQuantity(item.balance, ingredient.unit)}</p>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </PanelScrollModal>
    );
}

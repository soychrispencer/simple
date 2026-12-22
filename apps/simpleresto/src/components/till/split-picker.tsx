'use client';

import { FormError } from '@simple/ui/panel';
import { QuantityStepper } from '@/components/table-order/quantity-stepper';
import { accountItems, type AccountOrder } from '@/lib/account';
import { useT } from '@/lib/i18n';
import type { RestoSplit } from '@/lib/resto-api';
import { MoneyInput, parseAmount } from './money-input';

export type SplitDraft = { mode: 'all' | 'people' | 'items' | 'amount'; parts: number; text: string; items: Record<string, number> };

export const NO_SPLIT: SplitDraft = { mode: 'all', parts: 2, text: '', items: {} };

/** `undefined`: todavía falta elegir algo para poder cobrar. */
export function draftToSplit(draft: SplitDraft, orders: AccountOrder[], dueMinor: number, currency: string): RestoSplit | null | undefined {
    if (draft.mode === 'all') return null;
    if (draft.mode === 'people') return { kind: 'people', parts: draft.parts };
    if (draft.mode === 'amount') {
        const amountMinor = parseAmount(draft.text, currency);
        return amountMinor && amountMinor <= dueMinor ? { kind: 'amount', amountMinor } : undefined;
    }
    const items = accountItems(orders)
        .map((item) => ({ itemId: item.id, quantity: Math.min(item.left, draft.items[item.id] ?? 0) }))
        .filter((item) => item.quantity > 0);
    return items.length > 0 ? { kind: 'items', items } : undefined;
}

const MODES: Array<{ id: SplitDraft['mode']; label: string }> = [
    { id: 'all', label: 'Todo' },
    { id: 'people', label: 'Personas' },
    { id: 'items', label: 'Productos' },
    { id: 'amount', label: 'Monto' },
];

export function SplitPicker({ draft, orders, dueMinor, currency, money, legend = '¿Qué se cobra ahora?', disabled = false, onChange }: {
    draft: SplitDraft;
    orders: AccountOrder[];
    dueMinor: number;
    currency: string;
    money: (amountMinor: number) => string;
    legend?: string;
    disabled?: boolean;
    onChange: (draft: SplitDraft) => void;
}) {
    const t = useT();
    const items = accountItems(orders);
    const typed = parseAmount(draft.text, currency);
    const over = draft.mode === 'amount' && typed !== null && typed > dueMinor;
    return (
        <fieldset disabled={disabled} className="grid gap-3">
            <legend className="mb-2 text-sm font-medium">{t(legend)}</legend>
            <div className="ro-segment rt-split" role="tablist" aria-label="Dividir la cuenta">
                {MODES.map(({ id, label }) => (
                    <button key={id} type="button" role="tab" aria-selected={draft.mode === id} onClick={() => onChange({ ...draft, mode: id })}>{t(label)}</button>
                ))}
            </div>
            {draft.mode === 'people' ? (
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium">{draft.parts === 1 ? t('Última parte') : t('Entre {n} personas', { n: draft.parts })}</p>
                        <p className="text-[13px] text-fg-muted">{t('Se cobra una parte por vez.')}</p>
                    </div>
                    <QuantityStepper value={draft.parts} label="personas" onChange={(parts) => onChange({ ...draft, parts })} />
                </div>
            ) : draft.mode === 'amount' ? (
                <div>
                    <MoneyInput value={draft.text} currency={currency} onChange={(text) => onChange({ ...draft, text })} label="Monto a cobrar" invalid={over} autoFocus />
                    {over ? <FormError className="mt-1.5">Solo faltan {money(dueMinor)}.</FormError> : null}
                </div>
            ) : draft.mode === 'items' ? (
                <ul className="rp-surface rp-list" aria-label="Productos por cobrar">
                    {items.map((item) => {
                        const quantity = Math.min(item.left, draft.items[item.id] ?? 0);
                        const set = (next: number) => onChange({ ...draft, items: { ...draft.items, [item.id]: Math.max(0, Math.min(item.left, next)) } });
                        return (
                            <li key={item.id} className="rp-row rt-row">
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                    <input type="checkbox" className="rt-check" checked={quantity > 0} onChange={(event) => set(event.target.checked ? item.left : 0)} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold">{item.name}</span>
                                        <span className="block truncate text-[13px] text-fg-secondary">{money(item.unitPriceMinor)}{item.options.length > 0 ? ` · ${item.options.join(', ')}` : ''}</span>
                                    </span>
                                </label>
                                {item.left > 1 ? (
                                    <span className="rt-units">
                                        <button type="button" aria-label={`Uno menos de ${item.name}`} disabled={quantity === 0} onClick={() => set(quantity - 1)}>−</button>
                                        <span className="tabular-nums" aria-live="polite">{quantity} de {item.left}</span>
                                        <button type="button" aria-label={`Uno más de ${item.name}`} disabled={quantity >= item.left} onClick={() => set(quantity + 1)}>+</button>
                                    </span>
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            ) : null}
        </fieldset>
    );
}

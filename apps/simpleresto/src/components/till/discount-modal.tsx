'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { useApproval } from '@/components/approval-context';
import { FieldControl } from '@/components/ui/field-control';
import { percentOf } from '@/lib/account';
import { restoOrderingApi, type DiscountInput, type RestoLocation, type RestoOrder } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { MoneyInput, parseAmount } from './money-input';

type Kind = 'percent' | 'amount' | 'courtesy';
const REASONS: Record<Kind, string[]> = {
    percent: ['Cliente frecuente', 'Demora', 'Convenio'],
    amount: ['Error en el pedido', 'Demora', 'Cupón'],
    courtesy: ['Cortesía de la casa', 'Reclamo', 'Consumo del equipo'],
};

/** Descuento o cortesía sobre una cuenta que todavía no tiene cobros. */
export function DiscountModal({ location, orders, title, money, onClose, onApplied }: {
    location: RestoLocation;
    orders: RestoOrder[];
    title: string;
    money: (amountMinor: number) => string;
    onClose: () => void;
    onApplied: () => void;
}) {
    const { keyFor } = useIdempotentKey('discount');
    const { approve } = useApproval();
    const products = orders.reduce((sum, order) => sum + order.subtotalMinor, 0);
    const current = orders.reduce((sum, order) => sum + order.discountMinor, 0);
    const [kind, setKind] = useState<Kind>('percent');
    const [percent, setPercent] = useState('10');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    const value = kind === 'courtesy' ? 100 : kind === 'percent' ? Number(percent || 0) : parseAmount(amount, location.currency) ?? 0;
    const discount = Math.min(products, kind === 'amount' ? value : percentOf(products, value));

    async function send(input: Omit<DiscountInput, 'orderIds'>) {
        setBusy(true);
        setErrors({});
        const body = { orderIds: orders.map((order) => order.id).sort(), ...input };
        const result = await approve('discounts:apply', 'Autorizar descuento', (pin) => restoOrderingApi.discount(location.id, body, keyFor(body), pin));
        setBusy(false);
        if (!result) return;
        if (!result.ok) {
            setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
            return;
        }
        onApplied();
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const found: Record<string, string> = {};
        if (value < 1) found.value = 'Escribe cuánto descontar.';
        else if (kind === 'percent' && value > 100) found.value = 'Usa un porcentaje entre 1 y 100.';
        else if (kind === 'amount' && value > products) found.value = `Los productos suman ${money(products)}.`;
        if (!reason.trim()) found.reason = 'Elige o escribe el motivo.';
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        void send({ kind: kind === 'amount' ? 'amount' : 'percent', value, reason: reason.trim() });
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={`Descuento · ${title}`} size="md">
            <form onSubmit={submit} noValidate className="grid gap-6">
                {current > 0 ? (
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-bg-muted px-4 py-3 text-sm">
                        <span>Ya tiene {money(current)} de descuento{orders[0]?.discountReason ? ` · ${orders[0].discountReason}` : ''}</span>
                        <button type="button" className="rp-text-button shrink-0" disabled={busy} onClick={() => void send({ kind: 'none', value: 0, reason: '' })}>Quitar</button>
                    </div>
                ) : null}
                <div className="ro-segment" role="tablist" aria-label="Tipo de descuento">
                    {([['percent', 'Porcentaje'], ['amount', 'Monto'], ['courtesy', 'Cortesía']] as const).map(([id, label]) => (
                        <button key={id} type="button" role="tab" aria-selected={kind === id} onClick={() => { setKind(id); setReason(''); setErrors({}); }}>{label}</button>
                    ))}
                </div>
                {kind === 'percent' ? (
                    <PanelField label="Porcentaje">
                        <FieldControl error={errors.value}>
                            <input className="form-input tabular-nums" inputMode="numeric" value={percent} maxLength={3} disabled={busy} onChange={(event) => setPercent(event.target.value.replace(/\D/g, ''))} aria-invalid={Boolean(errors.value)} />
                        </FieldControl>
                    </PanelField>
                ) : kind === 'amount' ? (
                    <div>
                        <p className="mb-2 text-sm font-medium">Monto a descontar</p>
                        <MoneyInput value={amount} currency={location.currency} onChange={setAmount} label="Monto a descontar" invalid={Boolean(errors.value)} disabled={busy} />
                        {errors.value ? <FormError className="mt-1.5">{errors.value}</FormError> : null}
                    </div>
                ) : <p className="text-sm text-fg-secondary">La cuenta queda en cero. El motivo queda registrado para revisarlo después.</p>}
                <div className="grid gap-3">
                    <PanelField label="Motivo" required>
                        <FieldControl error={errors.reason}>
                            <input className="form-input" value={reason} maxLength={120} disabled={busy} onChange={(event) => setReason(event.target.value)} aria-invalid={Boolean(errors.reason)} />
                        </FieldControl>
                    </PanelField>
                    <div className="flex flex-wrap gap-2">
                        {REASONS[kind].map((text) => <button key={text} type="button" className="rt-chip" aria-pressed={reason === text} disabled={busy} onClick={() => setReason(text)}>{text}</button>)}
                    </div>
                </div>
                <p className="rt-change">Productos con descuento <strong>{money(products - discount)}</strong></p>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>{kind === 'courtesy' ? 'Dar cortesía' : `Descontar ${money(discount)}`}</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

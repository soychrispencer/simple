'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal } from '@simple/ui/panel';
import { FieldControl } from '@/components/ui/field-control';
import { restoTillApi, type RestoLocation, type RestoShift } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { MoneyInput, parseAmount } from './money-input';

export function differenceLabel(differenceMinor: number, money: (amountMinor: number) => string): string {
    if (differenceMinor === 0) return 'Cuadra';
    return differenceMinor > 0 ? `Sobran ${money(differenceMinor)}` : `Faltan ${money(-differenceMinor)}`;
}

/** Cierre de caja: lo que debería haber contra lo que se contó. */
export function CloseShiftModal({ open, location, shift, unpaidAccounts, onClose, onClosed }: {
    open: boolean;
    location: RestoLocation;
    shift: RestoShift;
    unpaidAccounts: number;
    onClose: () => void;
    onClosed: (shift: RestoShift) => void;
}) {
    const { keyFor } = useIdempotentKey('close-shift');
    const [counted, setCounted] = useState('');
    const [note, setNote] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: shift.currency as CurrencyCode });

    useEffect(() => {
        if (!open) return;
        setCounted('');
        setNote('');
        setError(null);
    }, [open]);

    if (!open) return null;
    const countedMinor = counted.trim() ? parseAmount(counted, shift.currency) : null;
    const difference = countedMinor === null ? null : countedMinor - shift.expectedCashMinor;

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        if (countedMinor === null) {
            setError('Cuenta el efectivo y escribe el total.');
            return;
        }
        setSaving(true);
        setError(null);
        const body = { countedCashMinor: countedMinor, note: note.trim() || null };
        const result = await restoTillApi.closeShift(location.id, shift.id, body, keyFor(body));
        setSaving(false);
        if (!result.ok) {
            setError(result.error.message);
            return;
        }
        onClosed(result.data);
    }

    const lines: Array<[string, number]> = [
        ['Efectivo inicial', shift.openingFloatMinor],
        ['Cobrado en efectivo', shift.byMethod.cash],
        ...(shift.cashTipsMinor ? [['Propinas en efectivo', shift.cashTipsMinor] as [string, number]] : []),
        ...(shift.cashInMinor ? [['Entradas', shift.cashInMinor] as [string, number]] : []),
        ...(shift.cashOutMinor ? [['Retiros', -shift.cashOutMinor] as [string, number]] : []),
    ];

    return (
        <PanelScrollModal open onClose={() => (saving ? undefined : onClose())} title="Cerrar caja" size="md">
            <form onSubmit={submit} noValidate className="grid gap-6">
                {unpaidAccounts > 0 ? (
                    <PanelNotice tone="warning">
                        {unpaidAccounts === 1 ? 'Queda 1 cuenta sin cobrar.' : `Quedan ${unpaidAccounts} cuentas sin cobrar.`} Lo que cobres después entra en el próximo turno.
                    </PanelNotice>
                ) : null}
                <dl className="grid gap-2 text-sm">
                    {lines.map(([label, amount]) => (
                        <div key={label} className="flex justify-between gap-4 text-fg-secondary"><dt>{label}</dt><dd className="tabular-nums">{amount < 0 ? `−${money(-amount)}` : money(amount)}</dd></div>
                    ))}
                    <div className="mt-1 flex items-baseline justify-between gap-4 border-t border-border pt-3 font-semibold"><dt>Debería haber</dt><dd className="text-lg tabular-nums">{money(shift.expectedCashMinor)}</dd></div>
                </dl>
                {shift.tipsMinor > 0 ? (
                    <section className="rounded-2xl bg-bg-muted px-4 py-3 text-sm" aria-label="Propinas por persona">
                        <p className="flex justify-between gap-4 font-semibold"><span>Propinas por persona</span><span className="tabular-nums">{money(shift.tipsMinor)}</span></p>
                        <ul className="mt-2 grid gap-1 text-fg-secondary">
                            {shift.tipsByPerson.map((person) => <li key={person.name ?? 'sin-persona'} className="flex justify-between gap-4"><span>{person.name ?? 'Sin asignar'}</span><span className="tabular-nums">{money(person.totalMinor)}</span></li>)}
                        </ul>
                        {shift.cashTipsMinor > 0 ? <p className="mt-2 text-[13px] text-fg-muted">Si ya repartiste propinas desde la caja, regístralo antes como retiro en “Mover efectivo”.</p> : null}
                    </section>
                ) : null}
                <div>
                    <p className="mb-2 text-sm font-medium">Efectivo contado</p>
                    <MoneyInput value={counted} currency={shift.currency} onChange={setCounted} label="Efectivo contado" invalid={Boolean(error)} disabled={saving} autoFocus />
                    {error ? <FormError className="mt-1.5">{error}</FormError> : null}
                    {difference !== null ? (
                        <p className="rt-diff mt-3" data-tone={difference === 0 ? 'ok' : 'off'} role="status">{differenceLabel(difference, money)}</p>
                    ) : null}
                </div>
                <PanelField label="Nota (opcional)">
                    <input className="form-input" value={note} onChange={(event) => setNote(event.target.value)} maxLength={280} placeholder="Por ejemplo, por qué hay diferencia" disabled={saving} />
                </PanelField>
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={saving}>Cerrar caja</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

/** Entrada o retiro de efectivo que no es una venta. */
export function CashMovementModal({ open, location, onClose, onRecorded }: {
    open: boolean;
    location: RestoLocation;
    onClose: () => void;
    onRecorded: () => void;
}) {
    const { keyFor, reset } = useIdempotentKey('cash-movement');
    const [kind, setKind] = useState<'in' | 'out'>('out');
    const [amount, setAmount] = useState('');
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!open) return;
        setKind('out');
        setAmount('');
        setReason('');
        setErrors({});
    }, [open]);

    if (!open) return null;

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const amountMinor = parseAmount(amount, location.currency);
        const found: Record<string, string> = {};
        if (!amountMinor) found.amountMinor = 'Escribe un monto mayor que cero.';
        if (!reason.trim()) found.reason = 'Escribe el motivo.';
        setErrors(found);
        if (!amountMinor || !reason.trim()) return;
        setSaving(true);
        const body = { kind, amountMinor, reason: reason.trim() };
        const result = await restoTillApi.recordCashMovement(location.id, body, keyFor(body));
        setSaving(false);
        if (!result.ok) {
            setErrors(result.error.details?.fieldErrors ?? { amountMinor: result.error.message });
            return;
        }
        reset();
        onRecorded();
    }

    return (
        <PanelScrollModal open onClose={() => (saving ? undefined : onClose())} title="Mover efectivo" size="md">
            <form onSubmit={submit} noValidate className="grid gap-6">
                <div className="ro-segment" role="tablist" aria-label="Tipo de movimiento">
                    <button type="button" role="tab" aria-selected={kind === 'out'} onClick={() => setKind('out')}>Retiro</button>
                    <button type="button" role="tab" aria-selected={kind === 'in'} onClick={() => setKind('in')}>Entrada</button>
                </div>
                <div>
                    <p className="mb-2 text-sm font-medium">Monto</p>
                    <MoneyInput value={amount} currency={location.currency} onChange={setAmount} label="Monto" invalid={Boolean(errors.amountMinor)} disabled={saving} />
                    {errors.amountMinor ? <FormError className="mt-1.5">{errors.amountMinor}</FormError> : null}
                </div>
                <PanelField label="Motivo" required>
                    <FieldControl error={errors.reason}>
                        <input className="form-input" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={120} placeholder={kind === 'out' ? 'Compra de hielo' : 'Sencillo para vuelto'} disabled={saving} aria-invalid={Boolean(errors.reason)} />
                    </FieldControl>
                </PanelField>
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={saving}>{kind === 'out' ? 'Registrar retiro' : 'Registrar entrada'}</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

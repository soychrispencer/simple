'use client';

import { useState, type FormEvent } from 'react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSelect } from '@simple/ui/panel';
import { amountText, MoneyInput, parseAmount } from '@/components/till/money-input';
import { FieldControl } from '@/components/ui/field-control';
import { EXPENSE_CATEGORY, EXPENSE_SOURCE, financeApi, type ExpenseCategory, type ExpensePayment, type ExpenseSource, type RestoExpense } from '@/lib/finance-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import type { FinanceProps } from './shared';

const CATEGORIES = (Object.keys(EXPENSE_CATEGORY) as ExpenseCategory[]).filter((id) => id !== 'purchases');

/** De dónde salió el dinero y cuándo. */
export function PaymentFields({ value, today, disabled, error, onChange }: { value: ExpensePayment; today: string; disabled: boolean; error?: string; onChange: (value: ExpensePayment) => void }) {
    return (
        <div className="grid gap-5 sm:grid-cols-2">
            <PanelField label="Cómo se pagó">
                <PanelSelect value={value.from} disabled={disabled} onChange={(event) => { const from = event.target.value as ExpenseSource; onChange({ from, paidOn: from === 'till' ? today : value.paidOn }); }}>
                    {(Object.keys(EXPENSE_SOURCE) as ExpenseSource[]).map((id) => <option key={id} value={id}>{EXPENSE_SOURCE[id]}</option>)}
                </PanelSelect>
            </PanelField>
            {value.from === 'till' ? <p className="self-end pb-3 text-[13px] text-fg-secondary">Se descuenta ahora del efectivo de la caja abierta.</p> : (
                <PanelField label="Fecha de pago"><FieldControl error={error}><input type="date" className="form-input" value={value.paidOn} max={today} disabled={disabled} onChange={(event) => onChange({ ...value, paidOn: event.target.value })} /></FieldControl></PanelField>
            )}
        </div>
    );
}

export function ExpenseModal({ location, money, today, expense, onClose, onSaved }: FinanceProps & { expense: RestoExpense | null; onClose: () => void; onSaved: () => void }) {
    const { keyFor } = useIdempotentKey('expense');
    const rate = location.settings.taxRateBasisPoints;
    const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? 'rent');
    const [supplier, setSupplier] = useState(expense?.supplier ?? '');
    const [description, setDescription] = useState(expense?.description ?? '');
    const [documentNumber, setDocumentNumber] = useState(expense?.documentNumber ?? '');
    const [amount, setAmount] = useState(expense ? amountText(expense.amountMinor, location.currency) : '');
    const [withTax, setWithTax] = useState((expense?.taxMinor ?? 0) > 0);
    const [incurredOn, setIncurredOn] = useState(expense?.incurredOn ?? today);
    const [dueOn, setDueOn] = useState(expense?.dueOn ?? '');
    const [repeats, setRepeats] = useState(expense?.repeats ?? false);
    const [isPaid, setIsPaid] = useState(true);
    const [payment, setPayment] = useState<ExpensePayment>({ paidOn: today, from: 'transfer' });
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const amountMinor = parseAmount(amount, location.currency);
    // El monto trae el impuesto dentro; lo que quede de redondeo va al neto.
    const taxMinor = withTax && amountMinor ? amountMinor - Math.round((amountMinor * 10_000) / (10_000 + rate)) : 0;
    const locked = expense?.paidOn != null;

    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (!amountMinor) return setErrors({ amountMinor: 'Escribe un monto mayor que cero.' });
        setBusy(true);
        setErrors({});
        const input = { category, supplier: supplier.trim() || null, description: description.trim() || null, documentNumber: documentNumber.trim() || null, amountMinor, taxMinor, incurredOn, dueOn: !expense && isPaid ? null : dueOn || null, repeats };
        const body = { ...input, payment: isPaid ? payment : null };
        const result = expense ? await financeApi.updateExpense(location.id, expense.id, input) : await financeApi.createExpense(location.id, body, keyFor(body));
        setBusy(false);
        if (result.ok) return onSaved();
        const fields = result.error.details?.fieldErrors ?? {};
        setErrors({ ...fields, form: result.error.message });
    }

    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title={expense ? 'Editar gasto' : 'Registrar gasto'} size="md">
            <form onSubmit={submit} noValidate className="grid gap-5">
                <div>
                    <p className="mb-2 text-sm font-medium">Total a pagar</p>
                    <MoneyInput value={amount} currency={location.currency} label="Total a pagar" invalid={Boolean(errors.amountMinor)} autoFocus={!expense} disabled={busy || locked} onChange={setAmount} />
                    {errors.amountMinor ? <FormError className="mt-1.5">{errors.amountMinor}</FormError> : null}
                    {locked ? <p className="mt-2 text-[13px] text-fg-muted">Ya está pagado. Deshaz el pago para cambiar el monto.</p> : null}
                    {rate > 0 ? <label className="mt-3 flex items-center gap-3 text-sm"><input type="checkbox" className="rt-check" checked={withTax} disabled={busy} onChange={(event) => setWithTax(event.target.checked)} /><span>Tengo factura con impuesto{taxMinor > 0 ? <span className="text-fg-muted"> · incluye {money(taxMinor)}</span> : null}</span></label> : null}
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                    <PanelField label="Tipo de gasto"><PanelSelect value={category} disabled={busy} onChange={(event) => setCategory(event.target.value as ExpenseCategory)}>{CATEGORIES.map((id) => <option key={id} value={id}>{EXPENSE_CATEGORY[id]}</option>)}</PanelSelect></PanelField>
                    <PanelField label="A quién le pagas"><FieldControl error={errors.supplier}><input className="form-input" value={supplier} maxLength={120} disabled={busy} placeholder="Ej.: Inmobiliaria Sur" onChange={(event) => setSupplier(event.target.value)} /></FieldControl></PanelField>
                    <PanelField label="Detalle"><FieldControl error={errors.description}><input className="form-input" value={description} maxLength={160} disabled={busy} placeholder="Ej.: arriendo de diciembre" onChange={(event) => setDescription(event.target.value)} /></FieldControl></PanelField>
                    <PanelField label="N.º de documento (opcional)"><input className="form-input" value={documentNumber} maxLength={40} disabled={busy} onChange={(event) => setDocumentNumber(event.target.value)} /></PanelField>
                    <PanelField label="Fecha del gasto"><FieldControl error={errors.incurredOn}><input type="date" className="form-input" value={incurredOn} disabled={busy} onChange={(event) => setIncurredOn(event.target.value)} /></FieldControl></PanelField>
                    {expense ? expense.paidOn ? null : <PanelField label="Vence (opcional)"><input type="date" className="form-input" value={dueOn} disabled={busy} onChange={(event) => setDueOn(event.target.value)} /></PanelField> : null}
                </div>
                {expense ? null : (
                    <div className="grid gap-4">
                        <div className="ro-segment" role="tablist" aria-label="Estado del pago">
                            <button type="button" role="tab" aria-selected={isPaid} onClick={() => setIsPaid(true)}>Ya está pagado</button>
                            <button type="button" role="tab" aria-selected={!isPaid} onClick={() => setIsPaid(false)}>Queda por pagar</button>
                        </div>
                        {isPaid ? <PaymentFields value={payment} today={today} disabled={busy} error={errors['payment.paidOn'] ?? errors.paidOn} onChange={setPayment} />
                            : <PanelField label="Vence (opcional)"><input type="date" className="form-input sm:max-w-60" value={dueOn} disabled={busy} onChange={(event) => setDueOn(event.target.value)} /></PanelField>}
                    </div>
                )}
                <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="rt-check mt-0.5" checked={repeats} disabled={busy} onChange={(event) => setRepeats(event.target.checked)} /><span>Se repite cada mes<span className="block text-[13px] text-fg-muted">Al pagarlo, dejamos anotado el del mes siguiente.</span></span></label>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Guardar gasto</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

export function PayExpenseModal({ location, money, today, expense, onClose, onPaid }: FinanceProps & { expense: RestoExpense; onClose: () => void; onPaid: () => void }) {
    const { keyFor } = useIdempotentKey('pay-expense');
    const [payment, setPayment] = useState<ExpensePayment>({ paidOn: today, from: 'transfer' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        const result = await financeApi.payExpense(location.id, expense.id, payment, keyFor(payment));
        setBusy(false);
        if (result.ok) onPaid();
        else setError(result.error.message);
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Marcar como pagado" size="md">
            <form onSubmit={submit} className="grid gap-6">
                <div className="text-center"><p className="text-sm text-fg-secondary">{expense.supplier ?? expense.description}</p><p className="rt-total">{money(expense.amountMinor)}</p></div>
                <PaymentFields value={payment} today={today} disabled={busy} onChange={setPayment} />
                <p className="text-[13px] text-fg-muted">SimpleResto solo deja el registro: el pago lo haces tú.</p>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Registrar pago</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { money } from '@/components/public-menu/menu-browser';
import { SheetFrame } from '@/components/public-menu/sheet-frame';
import { NO_SPLIT, SplitPicker, draftToSplit, type SplitDraft } from '@/components/till/split-picker';
import { NO_TIP, TipPicker, tipAmount, type TipChoice } from '@/components/till/tip-picker';
import { previewCharge } from '@/lib/account';
import { guestKey } from '@/lib/guest-key';
import { useT } from '@/lib/i18n';
import { restoPublicApi, type GuestBill, type PublicOrder } from '@/lib/resto-api';
import { SheetAlert, SheetForm, SheetRow } from './sheet-form';

/** La cuenta en el teléfono del cliente: pagar todo o una parte, con propina voluntaria. */
export function BillSheet({ trackingToken, onPaid, onClose }: { trackingToken: string; onPaid: (order: PublicOrder) => void; onClose: () => void }) {
    const t = useT();
    const [bill, setBill] = useState<GuestBill | null>(null);
    const [draft, setDraft] = useState<SplitDraft>(NO_SPLIT);
    const [tip, setTip] = useState<TipChoice>(NO_TIP);
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        const result = await restoPublicApi.bill(trackingToken, guestKey());
        if (result.ok) setBill(result.data);
        else setError(result.error.message);
    }, [trackingToken]);
    useEffect(() => void load(), [load]);

    if (!bill) {
        return (
            <SheetFrame label={t('Tu cuenta')} onClose={onClose}>
                <div className="px-6 pb-10 pt-8 text-center text-sm text-fg-secondary">{error ? <SheetAlert>{error}</SheetAlert> : <p role="status">{t('Cargando la cuenta…')}</p>}</div>
            </SheetFrame>
        );
    }

    const { currency } = bill;
    const show = (amountMinor: number) => money(amountMinor, currency);
    const split = draftToSplit(draft, bill.orders, bill.dueMinor, currency);
    const amount = split === undefined ? 0 : previewCharge(bill.orders, split);
    const tipMinor = tipAmount(tip, amount, currency);
    const ready = split !== undefined && amount > 0 && tipMinor !== null;

    async function pay(event: FormEvent) {
        event.preventDefault();
        if (paying || !ready || split === undefined || tipMinor === null) return;
        setPaying(true);
        setError(null);
        const result = await restoPublicApi.paymentLink(trackingToken, { guestKey: guestKey(), split, tipMinor, expectedAmountMinor: amount });
        if (result.ok && result.data.checkoutUrl) {
            // Se mantiene "abriendo" hasta que carga Mercado Pago.
            window.location.assign(result.data.checkoutUrl);
            return;
        }
        setPaying(false);
        if (result.ok) {
            onPaid(result.data.order);
            return;
        }
        setError(result.error.message);
        // Otra persona pagó o está pagando: la cuenta que se ve quedó vieja.
        void load();
    }

    return (
        <SheetFrame label={t('Tu cuenta')} onClose={() => (paying ? undefined : onClose())}>
            <SheetForm
                title={bill.tableName ? t('La cuenta de {table}', { table: bill.tableName }) : t('Tu cuenta')}
                subtitle={bill.tableName && bill.dueMinor > 0 ? t('Paga aquí toda la cuenta o solo tu parte.') : undefined}
                onSubmit={pay}
                footer={bill.dueMinor > 0 ? (
                    <>
                        <SheetAlert>{error}</SheetAlert>
                        <button type="submit" className="rm-cta w-full justify-center tabular-nums" disabled={!ready || paying} aria-busy={paying}>
                            {paying ? t('Abriendo Mercado Pago…') : ready ? t('Pagar {amount}', { amount: show(amount + (tipMinor ?? 0)) }) : t('Pagar ahora')}
                        </button>
                        <p className="text-center text-xs text-fg-muted">{t('Pagas en Mercado Pago y vuelves a esta página.')} {t('Este resumen no es una boleta.')}</p>
                    </>
                ) : <button type="button" className="rm-cta w-full justify-center" onClick={onClose}>{t('Volver')}</button>}
            >
                <ul className="mt-5 grid gap-3">
                    {bill.orders.flatMap((order) => order.items).map((item) => (
                        <li key={item.id} className="flex items-start gap-3 text-[15px]" data-paid={item.paidQuantity >= item.quantity}>
                            <span className="ro-qty">{item.quantity}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block font-medium">{item.name}</span>
                                {item.modifiers.length > 0 ? <span className="block text-sm text-fg-secondary">{item.modifiers.map((modifier) => modifier.option).join(', ')}</span> : null}
                            </span>
                            <span className="tabular-nums">{show(item.lineTotalMinor)}</span>
                        </li>
                    ))}
                </ul>
                <div className="mt-5 grid gap-1.5 border-t border-border pt-4">
                    <SheetRow label="Total" value={show(bill.totalMinor)} />
                    {bill.paidMinor > 0 ? <SheetRow label={t('Pagado')} value={`−${show(bill.paidMinor)}`} /> : null}
                    <SheetRow label={t('Falta pagar')} value={show(bill.dueMinor)} strong />
                </div>
                {bill.reservedMinor > 0 ? <p className="mt-3 text-sm text-fg-secondary">{t('Otra persona está pagando {amount} en este momento.', { amount: show(bill.reservedMinor) })}</p> : null}
                {bill.dueMinor > 0 ? (
                    <div className="mt-7 grid gap-7 border-t border-border pt-6">
                        {bill.tableName ? <SplitPicker legend="¿Qué quieres pagar?" draft={draft} orders={bill.orders} dueMinor={bill.dueMinor} currency={currency} money={show} disabled={paying} onChange={setDraft} /> : null}
                        <TipPicker value={tip} baseMinor={amount} currency={currency} suggestedPercent={bill.tipSuggestionPercent} money={show} disabled={paying} onChange={setTip} />
                    </div>
                ) : <p className="mt-5 text-center text-[15px] font-semibold">{t('La cuenta ya está pagada.')}</p>}
            </SheetForm>
        </SheetFrame>
    );
}

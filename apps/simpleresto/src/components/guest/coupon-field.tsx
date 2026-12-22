'use client';

import { useState } from 'react';
import { IconTicket } from '@tabler/icons-react';
import { money } from '@/components/public-menu/menu-browser';
import { guestApi, type CouponRule } from '@/lib/customers-api';
import { useT } from '@/lib/i18n';

/** Cupón escrito por el cliente. El descuento mostrado es una estimación: lo aplica el servidor al pedir. */
export function useCoupon(slug: string, subtotalMinor: number) {
    const [rule, setRule] = useState<CouponRule | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const reached = rule !== null && subtotalMinor >= rule.minSubtotalMinor;
    const discountMinor = !rule || !reached ? 0 : Math.min(subtotalMinor, rule.kind === 'amount' ? rule.value : Math.round((subtotalMinor * rule.value) / 100));

    async function apply(code: string) {
        setBusy(true);
        setError(null);
        const result = await guestApi.checkCoupon(slug, code.trim(), subtotalMinor);
        setBusy(false);
        if (result.ok) setRule(result.data);
        else setError(result.error.message);
    }
    return { rule, reached, code: reached ? rule.code : null, discountMinor, busy, error, apply, remove: () => { setRule(null); setError(null); } };
}

export function CouponField({ coupon, currency }: { coupon: ReturnType<typeof useCoupon>; currency: string }) {
    const t = useT();
    const [open, setOpen] = useState(false);
    const [code, setCode] = useState('');
    if (coupon.rule) {
        return (
            <div className="rm-last-order mt-5">
                <IconTicket size={18} stroke={1.8} aria-hidden />
                <span className="min-w-0 flex-1"><strong>{coupon.rule.code}</strong> · {coupon.reached ? `−${money(coupon.discountMinor, currency)}` : t('Desde {amount} en productos', { amount: money(coupon.rule.minSubtotalMinor, currency) })}</span>
                <button type="button" className="h-9 font-semibold underline underline-offset-4" onClick={coupon.remove}>{t('Quitar')}</button>
            </div>
        );
    }
    if (!open) return <button type="button" className="mt-4 inline-flex h-11 items-center gap-2 text-sm font-semibold" onClick={() => setOpen(true)}><IconTicket size={18} stroke={1.8} aria-hidden /> {t('Tengo un cupón')}</button>;
    // Vive dentro del formulario del pedido: Enter aplica el cupón, no envía el pedido.
    const send = () => { if (code.trim() && !coupon.busy) void coupon.apply(code); };
    return (
        <div className="mt-5">
            <div className="flex gap-2">
                <input className="form-input min-w-0 flex-1 uppercase" value={code} maxLength={20} autoFocus autoComplete="off" autoCapitalize="characters" placeholder={t('Código del cupón')} aria-label={t('Código del cupón')} aria-invalid={Boolean(coupon.error)} onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); send(); } }} />
                <button type="button" className="rt-chip h-auto!" disabled={!code.trim() || coupon.busy} onClick={send}>{t(coupon.busy ? 'Revisando…' : 'Aplicar')}</button>
            </div>
            {coupon.error ? <p role="alert" className="mt-2 text-sm font-medium text-(--color-error)">{coupon.error}</p> : null}
        </div>
    );
}

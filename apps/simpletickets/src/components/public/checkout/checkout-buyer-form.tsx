'use client';

import Link from 'next/link';
import { IconAlertCircle, IconLock } from '@tabler/icons-react';
import type { TicketCouponPreviewResponse } from '@simple/types';
import { formatClp } from '@/lib/format';

export function CheckoutBuyerForm({
    totalSelected,
    finalTotal,
    appliedCoupon,
    buyerFirstName,
    buyerLastName,
    buyerEmail,
    buyerPhone,
    couponCode,
    couponFeedback,
    applyingCoupon,
    acceptsBankTransfer,
    bankTransferInstructions,
    paymentMethod,
    transferReference,
    acceptTerms,
    marketingOptIn,
    submitting,
    error,
    onChangeFirstName,
    onChangeLastName,
    onChangeEmail,
    onChangePhone,
    onChangeCouponCode,
    onApplyCoupon,
    onChangePaymentMethod,
    onChangeTransferReference,
    onChangeAcceptTerms,
    onChangeMarketingOptIn,
    onBackToSelect,
    onSubmit,
}: {
    totalSelected: number;
    finalTotal: number;
    appliedCoupon: TicketCouponPreviewResponse | null;
    buyerFirstName: string;
    buyerLastName: string;
    buyerEmail: string;
    buyerPhone: string;
    couponCode: string;
    couponFeedback: string | null;
    applyingCoupon: boolean;
    acceptsBankTransfer: boolean;
    bankTransferInstructions: string | null;
    paymentMethod: 'mercadopago' | 'bank_transfer';
    transferReference: string;
    acceptTerms: boolean;
    marketingOptIn: boolean;
    submitting: boolean;
    error: string | null;
    onChangeFirstName: (v: string) => void;
    onChangeLastName: (v: string) => void;
    onChangeEmail: (v: string) => void;
    onChangePhone: (v: string) => void;
    onChangeCouponCode: (v: string) => void;
    onApplyCoupon: () => void;
    onChangePaymentMethod: (v: 'mercadopago' | 'bank_transfer') => void;
    onChangeTransferReference: (v: string) => void;
    onChangeAcceptTerms: (v: boolean) => void;
    onChangeMarketingOptIn: (v: boolean) => void;
    onBackToSelect: () => void;
    onSubmit: (e: React.FormEvent) => void;
}) {
    return (
        <form onSubmit={onSubmit} className="mt-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-(--bg-subtle) px-3.5 py-2.5 text-xs text-(--fg-secondary)">
                <div>
                    <span className="tickets-nums font-medium">{totalSelected} entrada(s)</span> · Total:{' '}
                    <strong className="tickets-nums text-(--fg)">
                        {finalTotal === 0 ? 'Gratis' : formatClp(finalTotal)}
                    </strong>
                    {appliedCoupon ? (
                        <span className="ml-1.5 font-medium text-(--accent-ink)">(cupón {appliedCoupon.code})</span>
                    ) : null}
                </div>
                <button
                    type="button"
                    onClick={onBackToSelect}
                    className="font-semibold text-(--accent-ink) underline"
                >
                    Cambiar
                </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <div>
                    <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Nombre *</label>
                    <input
                        type="text"
                        required
                        value={buyerFirstName}
                        onChange={(e) => onChangeFirstName(e.target.value)}
                        className="form-input h-10 w-full rounded-[10px]"
                        placeholder="Camila"
                    />
                </div>
                <div>
                    <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Apellido *</label>
                    <input
                        type="text"
                        required
                        value={buyerLastName}
                        onChange={(e) => onChangeLastName(e.target.value)}
                        className="form-input h-10 w-full rounded-[10px]"
                        placeholder="Rojas"
                    />
                </div>
            </div>

            <div>
                <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Correo electrónico *</label>
                <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => onChangeEmail(e.target.value)}
                    className="form-input h-10 w-full rounded-[10px]"
                    placeholder="camila@correo.cl"
                />
                <p className="mt-1 text-[11px] text-(--fg-muted)">
                    Enviaremos tus entradas QR y enlace de descarga a este correo.
                </p>
            </div>

            <div>
                <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Teléfono (opcional)</label>
                <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => onChangePhone(e.target.value)}
                    className="form-input h-10 w-full rounded-[10px]"
                    placeholder="+56 9 1234 5678"
                />
            </div>

            <div>
                <label className="mb-1 block text-xs font-medium text-(--fg-secondary)">Código de descuento (opcional)</label>
                <div className="flex gap-2">
                    <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => onChangeCouponCode(e.target.value)}
                        className="form-input h-10 flex-1 rounded-[10px] uppercase"
                        placeholder="EJ: AMIGOS10"
                    />
                    <button
                        type="button"
                        disabled={applyingCoupon || !couponCode.trim()}
                        onClick={onApplyCoupon}
                        className="h-10 rounded-[10px] border border-(--border) bg-(--surface) px-3.5 text-xs font-semibold text-(--fg) transition hover:bg-(--bg-subtle) disabled:opacity-40"
                    >
                        {applyingCoupon ? 'Validando…' : 'Aplicar'}
                    </button>
                </div>
                {couponFeedback ? (
                    <p className={`mt-1 text-[11px] ${appliedCoupon ? 'text-(--accent-ink) font-medium' : 'text-(--fg-muted)'}`}>
                        {couponFeedback}
                    </p>
                ) : null}
            </div>

            {finalTotal > 0 && acceptsBankTransfer ? (
                <div className="space-y-2.5 rounded-xl border border-(--border) bg-(--bg-subtle) p-3.5">
                    <p className="text-xs font-semibold text-(--fg)">Medio de pago</p>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            onClick={() => onChangePaymentMethod('mercadopago')}
                            className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                                paymentMethod === 'mercadopago'
                                    ? 'border-(--accent) bg-(--accent-soft) font-semibold text-(--fg)'
                                    : 'border-(--border) bg-(--surface) text-(--fg-secondary)'
                            }`}
                        >
                            Mercado Pago
                            <span className="mt-0.5 block text-[10px] font-normal text-(--fg-muted)">QR inmediato</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onChangePaymentMethod('bank_transfer')}
                            className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                                paymentMethod === 'bank_transfer'
                                    ? 'border-(--accent) bg-(--accent-soft) font-semibold text-(--fg)'
                                    : 'border-(--border) bg-(--surface) text-(--fg-secondary)'
                            }`}
                        >
                            Transferencia
                            <span className="mt-0.5 block text-[10px] font-normal text-(--fg-muted)">Validación manual</span>
                        </button>
                    </div>
                    {paymentMethod === 'bank_transfer' ? (
                        <div className="space-y-2 pt-1">
                            {bankTransferInstructions ? (
                                <pre className="whitespace-pre-wrap rounded-lg border border-(--border) bg-(--surface) p-2.5 font-sans text-[11px] leading-relaxed text-(--fg-secondary)">
                                    {bankTransferInstructions}
                                </pre>
                            ) : null}
                            <input
                                type="text"
                                value={transferReference}
                                onChange={(e) => onChangeTransferReference(e.target.value)}
                                placeholder="Nombre de quien transfiere o N° comprobante (opcional)"
                                className="form-input h-9 w-full rounded-[8px] text-xs"
                            />
                        </div>
                    ) : null}
                </div>
            ) : null}

            <label className="flex items-start gap-2 text-xs text-(--fg-secondary)">
                <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => onChangeAcceptTerms(e.target.checked)}
                    className="mt-0.5"
                />
                <span>
                    Acepto los <Link href="/terminos" className="underline">términos</Link> y la{' '}
                    <Link href="/privacidad" className="underline">política de privacidad</Link> (Ley 21.719).
                </span>
            </label>

            <label className="flex items-start gap-2 text-xs text-(--fg-muted)">
                <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => onChangeMarketingOptIn(e.target.checked)}
                    className="mt-0.5"
                />
                <span>Quiero recibir novedades de futuros eventos de este organizador.</span>
            </label>

            {error ? (
                <div className="flex items-start gap-2 rounded-xl border border-(--color-error-border) bg-(--color-error-bg) p-3 text-xs text-(--color-error-text)">
                    <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                </div>
            ) : null}

            <button
                type="submit"
                disabled={submitting}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-(--accent) text-sm font-semibold text-(--accent-contrast) transition hover:opacity-90 disabled:opacity-50"
            >
                <IconLock size={15} />
                {submitting
                    ? 'Reservando entradas…'
                    : finalTotal === 0
                        ? 'Confirmar entradas gratis'
                        : paymentMethod === 'bank_transfer'
                            ? `Reservar por transferencia (${formatClp(finalTotal)})`
                            : `Ir a pagar ${formatClp(finalTotal)}`}
            </button>
            <p className="text-center text-[11px] text-(--fg-muted)">
                {paymentMethod === 'bank_transfer' && finalTotal > 0
                    ? 'Tu cupo queda reservado por 24 horas mientras el organizador confirma tu transferencia.'
                    : 'Reserva garantizada por 15 minutos al iniciar el pago.'}
            </p>
        </form>
    );
}

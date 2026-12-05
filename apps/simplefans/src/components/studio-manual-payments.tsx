'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    IconBuildingBank,
    IconCheck,
    IconClockHour4,
    IconLink,
    IconPhoto,
    IconReceipt,
    IconX,
} from '@tabler/icons-react';
import {
    FANS_PREPAID_OPTIONS,
    fansFetch,
    formatFansMoney,
    resolveLocalCurrencyForCountry,
    type FansBankTransferData,
    type FansCurrencyCode,
    type FansManualPaymentReviewItem,
} from '@/lib/fans-api';

const EMPTY_BANK: FansBankTransferData = {
    bank: '',
    accountType: '',
    accountNumber: '',
    holderName: '',
    holderRut: '',
    holderEmail: '',
};

const BANK_CURRENCIES: Array<{ code: FansCurrencyCode; label: string }> = [
    { code: 'USD', label: 'Dólares (USD)' },
    { code: 'CLP', label: 'Pesos chilenos (CLP)' },
    { code: 'MXN', label: 'Pesos mexicanos (MXN)' },
    { code: 'COP', label: 'Pesos colombianos (COP)' },
    { code: 'ARS', label: 'Pesos argentinos (ARS)' },
    { code: 'PEN', label: 'Soles (PEN)' },
    { code: 'BRL', label: 'Reales (BRL)' },
];

const ACCOUNT_TYPES =['Cuenta Corriente', 'Cuenta Vista', 'Cuenta RUT', 'Cuenta de Ahorro'];

const inputClass = 'h-9 w-full rounded-xl border px-3 text-xs';
const inputStyle = { borderColor: 'var(--border)', background: 'var(--bg)', color: 'var(--fg)' } as const;

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            onClick={() => onChange(!checked)}
            className="relative h-6 w-11 shrink-0 rounded-full transition"
            style={{ background: checked ? 'var(--accent)' : 'var(--border)' }}
        >
            <span
                className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all"
                style={{ left: checked ? '1.375rem' : '0.125rem' }}
            />
        </button>
    );
}

/** Configuración de transferencia, link de pago y prepago (solo titular / contabilidad). */
export function ManualPaymentMethodsCard({
    profile,
    onRefresh,
    onNotice,
}: {
    profile: any;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
}) {
    const [acceptsTransfer, setAcceptsTransfer] = useState<boolean>(Boolean(profile?.acceptsTransfer));
    const defaultBank = (): FansBankTransferData => ({
        ...EMPTY_BANK,
        currency: resolveLocalCurrencyForCountry(profile?.countryCode),
    });
    const [bank, setBank] = useState<FansBankTransferData>(profile?.bankTransferData ?? defaultBank());
    const [acceptsLink, setAcceptsLink] = useState<boolean>(Boolean(profile?.acceptsPaymentLink));
    const [linkUrl, setLinkUrl] = useState<string>(profile?.paymentLinkUrl ?? '');
    const [prepaidEnabled, setPrepaidEnabled] = useState<boolean>(profile?.prepaidPlansEnabled !== false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setAcceptsTransfer(Boolean(profile?.acceptsTransfer));
        setBank(profile?.bankTransferData ?? defaultBank());
        setAcceptsLink(Boolean(profile?.acceptsPaymentLink));
        setLinkUrl(profile?.paymentLinkUrl ?? '');
        setPrepaidEnabled(profile?.prepaidPlansEnabled !== false);
    }, [profile?.id, profile?.acceptsTransfer, profile?.bankTransferData, profile?.acceptsPaymentLink, profile?.paymentLinkUrl, profile?.prepaidPlansEnabled]);

    const setBankField = (key: keyof FansBankTransferData, value: string) => setBank((prev) => ({ ...prev, [key]: value }));

    async function handleSave() {
        setSaving(true);
        const res = await fansFetch(`/api/fans/studio/profiles/${profile.id}/payments/manual`, {
            method: 'PATCH',
            body: JSON.stringify({
                acceptsTransfer,
                bankTransferData: acceptsTransfer || bank.accountNumber ? bank : undefined,
                acceptsPaymentLink: acceptsLink,
                paymentLinkUrl: acceptsLink || linkUrl.trim() ? linkUrl.trim() : undefined,
                prepaidPlansEnabled: prepaidEnabled,
            }),
        });
        setSaving(false);
        if (res.ok) {
            onNotice((res as any).message || 'Medios de cobro guardados.');
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos guardar los medios de cobro.');
        }
    }

    return (
        <div className="lg:col-span-2 rounded-3xl border p-5 space-y-5" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div>
                <h3 className="text-sm font-bold">Transferencia y link de pago</h3>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                    El fan paga directo a ti y sube su comprobante. Tú lo confirmas con un toque y su acceso se activa.
                    Sirven también para perfiles +18. Cada medio cobra lo suyo: SimpleFans no cobra comisión.
                </p>
            </div>

            {/* Transferencia */}
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <IconBuildingBank size={18} style={{ color: 'var(--accent)' }} className="shrink-0 mt-0.5" />
                        <div>
                            <div className="text-xs font-bold">Transferencia bancaria</div>
                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Sin comisión · confirmas tú</div>
                        </div>
                    </div>
                    <Toggle checked={acceptsTransfer} onChange={setAcceptsTransfer} label="Recibir transferencias" />
                </div>
                {acceptsTransfer ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input className={inputClass} style={inputStyle} placeholder="Banco" value={bank.bank} onChange={(e) => setBankField('bank', e.target.value)} />
                        <select className={inputClass} style={inputStyle} value={bank.accountType} onChange={(e) => setBankField('accountType', e.target.value)}>
                            <option value="">Tipo de cuenta</option>
                            {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <input className={inputClass} style={inputStyle} placeholder="Número de cuenta" inputMode="numeric" value={bank.accountNumber} onChange={(e) => setBankField('accountNumber', e.target.value)} />
                        <input className={inputClass} style={inputStyle} placeholder="Titular" value={bank.holderName} onChange={(e) => setBankField('holderName', e.target.value)} />
                        <input className={inputClass} style={inputStyle} placeholder="RUT del titular" value={bank.holderRut} onChange={(e) => setBankField('holderRut', e.target.value)} />
                        <input className={inputClass} style={inputStyle} placeholder="Correo del titular" type="email" value={bank.holderEmail} onChange={(e) => setBankField('holderEmail', e.target.value)} />
                        <label className="sm:col-span-2 flex flex-col gap-1">
                            <span className="text-[11px] font-semibold" style={{ color: 'var(--fg-muted)' }}>Moneda de la cuenta</span>
                            <select
                                className={inputClass}
                                style={inputStyle}
                                value={bank.currency ?? 'USD'}
                                onChange={(e) => setBankField('currency', e.target.value)}
                            >
                                {BANK_CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                            </select>
                        </label>
                        <p className="sm:col-span-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            Tus precios siguen en USD. Si tu cuenta es en otra moneda, al fan le mostramos cuánto transferir
                            en esa moneda según el tipo de cambio del día. Estos datos solo se muestran al fan cuando elige pagar por transferencia.
                        </p>
                    </div>
                ) : null}
            </div>

            {/* Link de pago */}
            <div className="space-y-3 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                        <IconLink size={18} style={{ color: 'var(--accent)' }} className="shrink-0 mt-0.5" />
                        <div>
                            <div className="text-xs font-bold">Link de pago</div>
                            <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>Comisión de tu proveedor · confirmas tú</div>
                        </div>
                    </div>
                    <Toggle checked={acceptsLink} onChange={setAcceptsLink} label="Recibir pagos con link" />
                </div>
                {acceptsLink ? (
                    <div className="space-y-1.5">
                        <input className={inputClass} style={inputStyle} placeholder="https://… tu link de pago" type="url" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
                        <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                            Usa un proveedor que acepte tu tipo de contenido: tú respondes por las reglas de tu medio de pago.
                        </p>
                    </div>
                ) : null}
            </div>

            {/* Prepago */}
            <div className="flex items-center justify-between gap-3 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
                <div>
                    <div className="text-xs font-bold">Planes prepagados</div>
                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                        Tus fans pueden pagar {FANS_PREPAID_OPTIONS.filter((o) => o.months > 1).map((o) => `${o.months} meses (−${o.discountPct}%)`).join(', ')} y renovar menos veces.
                    </div>
                </div>
                <Toggle checked={prepaidEnabled} onChange={setPrepaidEnabled} label="Ofrecer planes prepagados" />
            </div>

            <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-9 rounded-xl px-4 text-xs font-bold transition hover:opacity-95 disabled:opacity-50"
                style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
                {saving ? 'Guardando...' : 'Guardar medios de cobro'}
            </button>
        </div>
    );
}

/** Lista de pagos por transferencia / link para confirmar o rechazar. */
export function PendingManualPaymentsCard({
    profileId,
    displayCurrency,
    onRefresh,
    onNotice,
}: {
    profileId: string;
    displayCurrency?: FansCurrencyCode;
    onRefresh: () => void;
    onNotice: (msg: string) => void;
}) {
    const [orders, setOrders] = useState<FansManualPaymentReviewItem[] | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [proofOpenId, setProofOpenId] = useState<string | null>(null);
    const [rejectingId, setRejectingId] = useState<string | null>(null);
    const [rejectReason, setRejectReason] = useState('');

    const load = useCallback(async () => {
        const res = await fansFetch<{ orders: FansManualPaymentReviewItem[] }>(`/api/fans/studio/profiles/${profileId}/payments/manual-orders`);
        setOrders(res.ok ? res.orders ?? [] : []);
    }, [profileId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function review(orderId: string, decision: 'approve' | 'reject') {
        setBusyId(orderId);
        const res = await fansFetch(`/api/fans/studio/profiles/${profileId}/payments/manual-orders/${orderId}/review`, {
            method: 'POST',
            body: JSON.stringify({ decision, reason: decision === 'reject' ? rejectReason.trim() : undefined }),
        });
        setBusyId(null);
        if (res.ok) {
            onNotice(decision === 'approve' ? 'Pago confirmado. El fan ya tiene acceso.' : 'Pago rechazado. Le avisamos al fan.');
            setRejectingId(null);
            setRejectReason('');
            await load();
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos actualizar el pago.');
        }
    }

    if (!orders || orders.length === 0) return null;

    const pending = orders.filter((o) => o.status === 'pending');
    const reviewed = orders.filter((o) => o.status !== 'pending').slice(0, 5);
    const money = (o: FansManualPaymentReviewItem) => formatFansMoney(o.amount, o.currency ?? displayCurrency ?? 'CLP');

    return (
        <div className="rounded-3xl border p-5 space-y-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold flex items-center gap-2">
                    <IconReceipt size={18} style={{ color: 'var(--accent)' }} />
                    Pagos por confirmar
                </h3>
                {pending.length > 0 ? (
                    <span className="rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 px-2.5 py-0.5 text-[11px] font-bold">
                        {pending.length} pendiente{pending.length === 1 ? '' : 's'}
                    </span>
                ) : null}
            </div>

            {pending.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>No tienes pagos pendientes.</p>
            ) : (
                <ul className="space-y-3">
                    {pending.map((o) => (
                        <li key={o.id} className="rounded-2xl border p-3.5 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <div className="text-xs font-bold truncate">{o.payerName}</div>
                                    <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        {o.title}{o.prepaidMonths > 1 ? ` · ${o.prepaidMonths} meses` : ''} · {o.providerLabel}
                                    </div>
                                    <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--fg-muted)' }}>Ref. {o.reference}</div>
                                </div>
                                <div className="text-right">
                                    <div className="text-sm font-extrabold">{money(o)}</div>
                                    {o.local ? (
                                        <div className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                            ≈ {formatFansMoney(o.local.localAmount, o.local.localCurrency)} {o.local.localCurrency}
                                        </div>
                                    ) : null}
                                </div>
                            </div>

                            {o.hasProof ? (
                                <div>
                                    <button
                                        type="button"
                                        onClick={() => setProofOpenId(proofOpenId === o.id ? null : o.id)}
                                        className="inline-flex items-center gap-1.5 text-[11px] font-bold"
                                        style={{ color: 'var(--accent)' }}
                                    >
                                        <IconPhoto size={14} />
                                        {proofOpenId === o.id ? 'Ocultar comprobante' : 'Ver comprobante'}
                                    </button>
                                    {proofOpenId === o.id ? (
                                        <img
                                            src={`/api/fans/studio/profiles/${profileId}/payments/manual-orders/${o.id}/proof`}
                                            alt={`Comprobante de ${o.payerName}`}
                                            className="mt-2 max-h-96 w-auto rounded-xl border"
                                            style={{ borderColor: 'var(--border)' }}
                                        />
                                    ) : null}
                                </div>
                            ) : (
                                <div className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                    <IconClockHour4 size={14} />
                                    El fan aún no sube su comprobante. Puedes confirmar si ya ves el pago en tu cuenta.
                                </div>
                            )}

                            {rejectingId === o.id ? (
                                <div className="space-y-2">
                                    <input
                                        className={inputClass}
                                        style={inputStyle}
                                        placeholder="Motivo (opcional): no veo el pago, monto incorrecto…"
                                        value={rejectReason}
                                        onChange={(e) => setRejectReason(e.target.value)}
                                        maxLength={300}
                                    />
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            disabled={busyId === o.id}
                                            onClick={() => review(o.id, 'reject')}
                                            className="h-9 flex-1 rounded-xl px-3 text-xs font-bold bg-rose-500 text-white disabled:opacity-50"
                                        >
                                            Rechazar pago
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { setRejectingId(null); setRejectReason(''); }}
                                            className="h-9 rounded-xl border px-3 text-xs font-semibold"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                        >
                                            Cancelar
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        disabled={busyId === o.id}
                                        onClick={() => review(o.id, 'approve')}
                                        className="h-10 flex-1 rounded-xl px-3 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                                        style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
                                    >
                                        <IconCheck size={15} />
                                        {busyId === o.id ? 'Confirmando...' : 'Confirmar pago'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={busyId === o.id}
                                        onClick={() => setRejectingId(o.id)}
                                        className="h-10 rounded-xl border px-3 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                                    >
                                        <IconX size={15} />
                                        Rechazar
                                    </button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {reviewed.length > 0 ? (
                <div className="border-t pt-3 space-y-1.5" style={{ borderColor: 'var(--border)' }}>
                    <div className="text-[11px] font-bold" style={{ color: 'var(--fg-muted)' }}>Revisados recientemente</div>
                    {reviewed.map((o) => (
                        <div key={o.id} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="truncate">{o.payerName} · {money(o)}</span>
                            <span className={o.status === 'approved' ? 'text-emerald-600 dark:text-emerald-400 font-bold' : 'text-rose-500 font-bold'}>
                                {o.status === 'approved' ? 'Confirmado' : 'Rechazado'}
                            </span>
                        </div>
                    ))}
                </div>
            ) : null}
        </div>
    );
}

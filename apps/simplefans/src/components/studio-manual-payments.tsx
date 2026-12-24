'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    FANS_PREPAID_OPTIONS,
    fansFetch,
    formatFansMoney,
    resolveLocalCurrencyForCountry,
    type FansBankTransferData,
    type FansCurrencyCode,
    type FansManualPaymentReviewItem,
} from '@/lib/fans-api';
import { PanelField, PanelSwitch } from '@simple/ui/panel';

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

const ACCOUNT_TYPES = ['Cuenta Corriente', 'Cuenta Vista', 'Cuenta RUT', 'Cuenta de Ahorro'];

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
    const [instantAccess, setInstantAccess] = useState<boolean>(Boolean(profile?.manualInstantAccess));
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setAcceptsTransfer(Boolean(profile?.acceptsTransfer));
        setBank(profile?.bankTransferData ?? defaultBank());
        setAcceptsLink(Boolean(profile?.acceptsPaymentLink));
        setLinkUrl(profile?.paymentLinkUrl ?? '');
        setPrepaidEnabled(profile?.prepaidPlansEnabled !== false);
        setInstantAccess(Boolean(profile?.manualInstantAccess));
    }, [profile?.id, profile?.acceptsTransfer, profile?.bankTransferData, profile?.acceptsPaymentLink, profile?.paymentLinkUrl, profile?.prepaidPlansEnabled, profile?.manualInstantAccess]);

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
                manualInstantAccess: instantAccess,
            }),
        });
        setSaving(false);
        if (res.ok) {
            onNotice('Guardado.');
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos guardar los medios de cobro.');
        }
    }

    const field = (label: string, key: keyof FansBankTransferData, props: { type?: string; inputMode?: 'numeric' } = {}) => (
        <PanelField label={label}><input {...props} value={bank[key] ?? ''} onChange={(e) => setBankField(key, e.target.value)} className="form-input" /></PanelField>
    );
    const line = (title: string, detail: string, checked: boolean, onChange: (next: boolean) => void) => (
        <div className="flex items-start justify-between gap-4">
            <div><h3 className="font-semibold">{title}</h3><p className="text-sm text-(--fg-muted)">{detail}</p></div>
            <PanelSwitch checked={checked} onChange={onChange} ariaLabel={title} />
        </div>
    );
    const saved = profile?.bankTransferData ?? defaultBank();
    const changed = acceptsTransfer !== Boolean(profile?.acceptsTransfer)
        || acceptsLink !== Boolean(profile?.acceptsPaymentLink)
        || linkUrl !== (profile?.paymentLinkUrl ?? '')
        || prepaidEnabled !== (profile?.prepaidPlansEnabled !== false)
        || instantAccess !== Boolean(profile?.manualInstantAccess)
        || JSON.stringify(bank) !== JSON.stringify(saved);

    return (
        <div className="grid gap-6 py-5">
            <div className="grid gap-4">
                {line('Transferencia', 'Llega directo a tu banco. Tú confirmas con el comprobante.', acceptsTransfer, setAcceptsTransfer)}
                {acceptsTransfer ? (
                    <div className="animate-slide-down grid gap-4 sm:grid-cols-2">
                        {field('Banco', 'bank')}
                        <PanelField label="Tipo de cuenta">
                            <select className="form-select" value={bank.accountType} onChange={(e) => setBankField('accountType', e.target.value)}>
                                <option value="">Elegir</option>
                                {ACCOUNT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                            </select>
                        </PanelField>
                        {field('Número de cuenta', 'accountNumber', { inputMode: 'numeric' })}
                        {field('Titular', 'holderName')}
                        {field('RUT', 'holderRut')}
                        {field('Correo', 'holderEmail', { type: 'email' })}
                        <PanelField label="Moneda de la cuenta" hint="Le decimos a tu fan cuánto transferir al cambio del día." className="sm:col-span-2">
                            <select className="form-select" value={bank.currency ?? 'USD'} onChange={(e) => setBankField('currency', e.target.value)}>
                                {BANK_CURRENCIES.map((item) => <option key={item.code} value={item.code}>{item.label}</option>)}
                            </select>
                        </PanelField>
                    </div>
                ) : null}
            </div>
            <div className="grid gap-4 border-t border-(--border) pt-5">
                {line('Enlace de pago', 'El de cualquier servicio que uses. Tú confirmas con el comprobante.', acceptsLink, setAcceptsLink)}
                {acceptsLink ? <PanelField label="Tu enlace" hint="Revisa que el servicio acepte tu tipo de contenido."><input type="url" placeholder="https://" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} className="form-input" /></PanelField> : null}
            </div>
            <div className="border-t border-(--border) pt-5">{line('Vender varios meses juntos', FANS_PREPAID_OPTIONS.filter((option) => option.months > 1).map((option) => `${option.months} meses con ${option.discountPct}% menos`).join(', '), prepaidEnabled, setPrepaidEnabled)}</div>
            <div className="border-t border-(--border) pt-5">{line('Dar acceso al recibir el comprobante', 'Entra enseguida por 7 días mientras confirmas. Si lo rechazas, pierde el acceso.', instantAccess, setInstantAccess)}</div>
            {changed ? <button type="button" disabled={saving} onClick={() => void handleSave()} className="simple-chip simple-chip--ink simple-enter justify-self-start">{saving ? 'Guardando…' : 'Guardar cambios'}</button> : null}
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
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [bulkBusy, setBulkBusy] = useState(false);

    const toggleSelected = (orderId: string) => setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(orderId)) next.delete(orderId);
        else next.add(orderId);
        return next;
    });

    async function approveSelected() {
        if (selected.size === 0) return;
        setBulkBusy(true);
        const res = await fansFetch<{ approved: number; failed: Array<{ orderId: string; error: string }> }>(
            `/api/fans/studio/profiles/${profileId}/payments/manual-orders/approve-bulk`,
            { method: 'POST', body: JSON.stringify({ orderIds: [...selected] }) },
        );
        setBulkBusy(false);
        if (res.ok) {
            const failedCount = res.failed?.length ?? 0;
            onNotice(failedCount > 0
                ? `Confirmamos ${res.approved}. No pudimos con ${failedCount}.`
                : `Confirmamos ${res.approved}. Tus fans ya tienen acceso.`);
            setSelected(new Set());
            await load();
            onRefresh();
        } else {
            onNotice(res.error || 'No pudimos confirmar los pagos.');
        }
    }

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
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="type-section-title">{pending.length > 0 ? 'Pagos por confirmar' : 'Pagos revisados'}</h2>
                {pending.length > 1 ? (
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => setSelected(selected.size === pending.length ? new Set() : new Set(pending.map((order) => order.id)))} className="simple-chip">{selected.size === pending.length ? 'Quitar selección' : 'Elegir todos'}</button>
                        {selected.size > 0 ? <button type="button" disabled={bulkBusy} onClick={() => void approveSelected()} className="simple-chip simple-chip--ink">{bulkBusy ? 'Confirmando…' : `Confirmar ${selected.size}`}</button> : null}
                    </div>
                ) : null}
            </div>

            {pending.map((order) => (
                <article key={order.id} className="simple-card grid gap-4 p-5">
                    <div className="flex items-start gap-3">
                        {pending.length > 1 ? <input type="checkbox" className="mt-1 size-5 shrink-0 accent-(--fg)" aria-label={`Elegir el pago de ${order.payerName}`} checked={selected.has(order.id)} onChange={() => toggleSelected(order.id)} /> : null}
                        <div className="min-w-0 flex-1">
                            <h3 className="font-semibold">{order.payerName}</h3>
                            <p className="text-sm text-(--fg-muted)">{order.title}{order.prepaidMonths > 1 ? `, ${order.prepaidMonths} meses` : ''}. {order.providerLabel}, referencia {order.reference}</p>
                            {order.provisionalUntil ? <p className="text-sm text-(--fg-muted)">Ya tiene acceso hasta el {new Date(order.provisionalUntil).toLocaleDateString('es-CL', { day: 'numeric', month: 'long' })}, mientras confirmas.</p> : null}
                        </div>
                        <div className="shrink-0 text-right"><p className="text-lg font-semibold">{money(order)}</p>{order.local ? <p className="text-sm text-(--fg-muted)">{formatFansMoney(order.local.localAmount, order.local.localCurrency)}</p> : null}</div>
                    </div>
                    {order.hasProof ? (
                        proofOpenId === order.id ? <img src={`/api/fans/studio/profiles/${profileId}/payments/manual-orders/${order.id}/proof`} alt={`Comprobante de ${order.payerName}`} className="max-h-[32rem] w-auto rounded-[1.25rem] bg-(--bg-subtle)" /> : null
                    ) : <p className="text-(--fg-muted)">Todavía no sube el comprobante. Si ya ves el pago en tu cuenta, puedes confirmarlo.</p>}
                    {rejectingId === order.id ? (
                        <div className="animate-slide-down grid gap-3">
                            <PanelField label="Por qué lo rechazas, opcional"><input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} maxLength={300} placeholder="No veo el pago en mi cuenta" className="form-input" /></PanelField>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" disabled={busyId === order.id} onClick={() => void review(order.id, 'reject')} className="simple-chip simple-chip--ink">Rechazar pago</button>
                                <button type="button" onClick={() => { setRejectingId(null); setRejectReason(''); }} className="simple-chip simple-chip--soft">Cancelar</button>
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            <button type="button" disabled={busyId === order.id} onClick={() => void review(order.id, 'approve')} className="simple-chip simple-chip--ink">{busyId === order.id ? 'Confirmando…' : 'Confirmar'}</button>
                            {order.hasProof ? <button type="button" aria-expanded={proofOpenId === order.id} onClick={() => setProofOpenId(proofOpenId === order.id ? null : order.id)} className="simple-chip simple-chip--soft">{proofOpenId === order.id ? 'Ocultar comprobante' : 'Ver comprobante'}</button> : null}
                            <button type="button" disabled={busyId === order.id} onClick={() => setRejectingId(order.id)} className="simple-chip simple-chip--soft">Rechazar</button>
                        </div>
                    )}
                </article>
            ))}

            {reviewed.length > 0 ? (
                <ul className="simple-card px-5 py-2">
                    {reviewed.map((order) => <li key={order.id} className="simple-row justify-between"><span className="min-w-0"><span className="simple-row__title">{order.payerName}</span><span className="block text-sm text-(--fg-muted)">{order.status === 'approved' ? 'Confirmado' : 'Rechazado'}</span></span><span className="simple-row__end font-semibold">{money(order)}</span></li>)}
                </ul>
            ) : null}
        </section>
    );
}

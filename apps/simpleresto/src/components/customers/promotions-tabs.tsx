'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { IconBrandWhatsapp, IconCopy, IconGift, IconPlus, IconStarFilled, IconTicket } from '@tabler/icons-react';
import { FormError, PanelButton, PanelField, PanelNotice, PanelScrollModal, PanelSwitch, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { MoneyInput, parseAmount } from '@/components/till/money-input';
import { FieldControl } from '@/components/ui/field-control';
import { RowMenu } from '@/components/ui/row-menu';
import { StatTile } from '@/components/ui/stat-tile';
import { customersApi, type RestoCoupon, type RestoFeedbackList, type RestoGiftCard } from '@/lib/customers-api';
import type { RestoLocation, RestoResult } from '@/lib/resto-api';
import { useIdempotentKey } from '@/lib/use-idempotent-key';

type Props = { location: RestoLocation; money: (amountMinor: number) => string };
const day = (iso: string, timezone: string) => new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: timezone }).format(new Date(iso));
const plainDay = (date: string) => day(`${date}T12:00:00Z`, 'UTC');

export function useLoad<T>(fetcher: () => Promise<RestoResult<T>>) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(async () => {
        const result = await fetcher();
        if (result.ok) setData(result.data);
        setError(result.ok ? null : result.error.message);
    }, [fetcher]);
    useEffect(() => void load(), [load]);
    return { data, error, load };
}

export function Loading({ error, onRetry }: { error: string | null; onRetry: () => void }) {
    return error ? <div className="mt-6 grid justify-items-start gap-3"><PanelNotice tone="error">{error}</PanelNotice><PanelButton variant="secondary" onClick={onRetry}>Reintentar</PanelButton></div>
        : <div className="mt-6" role="status"><span className="sr-only">Cargando…</span><SkeletonList /></div>;
}

export function Empty({ icon: Icon, title, text, action, onAction }: { icon: typeof IconGift; title: string; text: string; action?: string; onAction?: () => void }) {
    return (
        <div className="rp-empty-hero mt-6 grid justify-items-center gap-2 px-6 py-14 text-center">
            <span className="rp-empty-icon"><Icon size={26} stroke={1.6} /></span>
            <h2 className="mt-3 font-display text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="max-w-md text-[15px] text-fg-secondary">{text}</p>
            {action ? <PanelButton variant="primary" className="mt-4 h-11 px-5" onClick={onAction}>{action}</PanelButton> : null}
        </div>
    );
}

// ── Cupones ──────────────────────────────────────────────────────────────────

export function CouponsTab({ location, money }: Props) {
    const { toast } = useToast();
    const fetcher = useCallback(() => customersApi.coupons(location.id), [location.id]);
    const { data, error, load } = useLoad<RestoCoupon[]>(fetcher);
    const [creating, setCreating] = useState(false);
    const modal = creating ? <CouponModal location={location} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void load(); toast('Cupón activo.', 'success'); }} /> : null;
    if (!data) return <Loading error={error} onRetry={() => void load()} />;
    if (data.length === 0) return <><Empty icon={IconTicket} title="Un código, un motivo para volver" text="Crea un cupón y compártelo donde quieras. Se usa al pedir desde el teléfono o al cobrar." action="Crear cupón" onAction={() => setCreating(true)} />{modal}</>;
    return (
        <div className="mt-6 grid grid-cols-1 gap-4">
            <PanelButton variant="primary" className="h-11 justify-self-start px-4" onClick={() => setCreating(true)}><IconPlus size={18} /> Crear cupón</PanelButton>
            <ul className="rp-surface rp-list">
                {data.map((coupon) => (
                    <li key={coupon.id} className="rp-row flex-row! items-center gap-4 px-4 py-3">
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold"><span className="font-mono tracking-wide">{coupon.code}</span> · {coupon.kind === 'percent' ? `${coupon.value}%` : money(coupon.value)}</p>
                            <p className="text-[13px] text-fg-muted">{[`${coupon.usedCount}${coupon.maxUses ? ` de ${coupon.maxUses}` : ''} ${coupon.usedCount === 1 && !coupon.maxUses ? 'uso' : 'usos'}`, coupon.discountedMinor > 0 ? `${money(coupon.discountedMinor)} descontados` : null, coupon.minSubtotalMinor > 0 ? `desde ${money(coupon.minSubtotalMinor)}` : null, coupon.startsOn ? `desde el ${plainDay(coupon.startsOn)}` : null, coupon.endsOn ? `hasta el ${plainDay(coupon.endsOn)}` : null].filter(Boolean).join(' · ')}</p>
                        </div>
                        <PanelSwitch checked={coupon.active} ariaLabel={`Cupón ${coupon.code} activo`} onChange={(active) => void customersApi.toggleCoupon(location.id, coupon.id, active).then((result) => { if (!result.ok) toast(result.error.message, 'error'); void load(); })} />
                    </li>
                ))}
            </ul>
            {modal}
        </div>
    );
}

function CouponModal({ location, onClose, onSaved }: { location: RestoLocation; onClose: () => void; onSaved: () => void }) {
    const [code, setCode] = useState('');
    const [kind, setKind] = useState<'percent' | 'amount'>('percent');
    const [value, setValue] = useState('10');
    const [minimum, setMinimum] = useState('');
    const [startsOn, setStartsOn] = useState('');
    const [endsOn, setEndsOn] = useState('');
    const [maxUses, setMaxUses] = useState('');
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    async function submit(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        const amount = kind === 'percent' ? Number(value) : parseAmount(value, location.currency) ?? 0;
        if (amount < 1) return setErrors({ value: 'Escribe cuánto descuenta.' });
        setBusy(true);
        setErrors({});
        const result = await customersApi.createCoupon(location.id, { code: code.trim(), kind, value: amount, minSubtotalMinor: minimum ? parseAmount(minimum, location.currency) ?? 0 : 0, startsOn: startsOn || null, endsOn: endsOn || null, maxUses: maxUses ? Number(maxUses) : null });
        setBusy(false);
        if (result.ok) onSaved();
        else setErrors(result.error.details?.fieldErrors ?? { form: result.error.message });
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Nuevo cupón" size="md">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-5">
                <PanelField label="Código" required><FieldControl error={errors.code}><input className="form-input font-mono uppercase tracking-wide" value={code} maxLength={20} autoFocus placeholder="VERANO10" onChange={(event) => setCode(event.target.value.replace(/[^a-zA-Z0-9]/g, ''))} aria-invalid={Boolean(errors.code)} /></FieldControl></PanelField>
                <div>
                    <div className="ro-segment mb-3" role="tablist" aria-label="Tipo de descuento">
                        <button type="button" role="tab" aria-selected={kind === 'percent'} onClick={() => { setKind('percent'); setValue('10'); }}>Porcentaje</button>
                        <button type="button" role="tab" aria-selected={kind === 'amount'} onClick={() => { setKind('amount'); setValue(''); }}>Monto fijo</button>
                    </div>
                    {kind === 'amount' ? <MoneyInput value={value} currency={location.currency} onChange={setValue} label="Monto que descuenta" invalid={Boolean(errors.value)} /> : <label className="flex items-center gap-2 text-sm"><input className="form-input w-24 tabular-nums" inputMode="numeric" maxLength={3} value={value} aria-label="Porcentaje que descuenta" aria-invalid={Boolean(errors.value)} onChange={(event) => setValue(event.target.value.replace(/\D/g, ''))} /> % de los productos</label>}
                    {errors.value ? <FormError className="mt-1.5">{errors.value}</FormError> : null}
                </div>
                <div><p className="mb-2 text-sm font-medium">Compra mínima (opcional)</p><MoneyInput value={minimum} currency={location.currency} onChange={setMinimum} label="Compra mínima" /></div>
                <div className="grid grid-cols-2 gap-3">
                    <PanelField label="Desde"><FieldControl error={errors.startsOn}><input type="date" className="form-input" value={startsOn} onChange={(event) => setStartsOn(event.target.value)} /></FieldControl></PanelField>
                    <PanelField label="Hasta"><FieldControl error={errors.endsOn}><input type="date" className="form-input" value={endsOn} onChange={(event) => setEndsOn(event.target.value)} aria-invalid={Boolean(errors.endsOn)} /></FieldControl></PanelField>
                </div>
                <PanelField label="Usos en total (opcional)"><FieldControl error={errors.maxUses}><input className="form-input tabular-nums" inputMode="numeric" maxLength={6} value={maxUses} placeholder="Sin límite" onChange={(event) => setMaxUses(event.target.value.replace(/\D/g, ''))} /></FieldControl></PanelField>
                {errors.form ? <PanelNotice tone="error">{errors.form}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Crear cupón</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

// ── Tarjetas de regalo ───────────────────────────────────────────────────────

const SALE_METHODS = [{ id: 'cash', label: 'Efectivo' }, { id: 'card_manual', label: 'Tarjeta' }, { id: 'other', label: 'Otro' }] as const;

export function GiftCardsTab({ location, money }: Props) {
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const fetcher = useCallback(() => customersApi.giftCards(location.id), [location.id]);
    const { data, error, load } = useLoad<{ outstandingMinor: number; items: RestoGiftCard[] }>(fetcher);
    const [selling, setSelling] = useState(false);
    const [sold, setSold] = useState<RestoGiftCard | null>(null);

    async function voidCard(card: RestoGiftCard) {
        if (!await confirm({ title: '¿Anular esta tarjeta?', message: `Deja de funcionar y se pierden los ${money(card.balanceMinor)} que quedan. Si devuelves el dinero en efectivo, regístralo como salida en Caja.`, confirmLabel: 'Anular tarjeta', tone: 'danger' })) return;
        const result = await customersApi.voidGiftCard(location.id, card.id);
        toast(result.ok ? 'Tarjeta anulada.' : result.error.message, result.ok ? 'success' : 'error');
        void load();
    }

    const modals = (
        <>
            {selling ? <SellGiftCardModal location={location} onClose={() => setSelling(false)} onSold={(card) => { setSelling(false); setSold(card); void load(); }} /> : null}
            {sold ? <GiftCardShare location={location} card={sold} money={money} onClose={() => setSold(null)} /> : null}
        </>
    );
    if (!data) return <Loading error={error} onRetry={() => void load()} />;
    if (data.items.length === 0) return <><Empty icon={IconGift} title="Vende hoy la comida de mañana" text="Cobras una tarjeta de regalo y la persona la usa cuando quiera, en una o varias visitas." action="Vender tarjeta" onAction={() => setSelling(true)} />{modals}</>;
    return (
        <div className="mt-6 grid grid-cols-1 gap-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
                <StatTile label="Saldo sin usar" value={<span className="text-[1.5rem]">{money(data.outstandingMinor)}</span>} hint="Lo que debes en comida" />
                <PanelButton variant="primary" className="h-11 justify-self-start px-4" onClick={() => setSelling(true)}><IconPlus size={18} /> Vender tarjeta</PanelButton>
            </div>
            <ul className="rp-surface rp-list">
                {data.items.map((card) => (
                    <li key={card.id} className="rp-row flex-row! items-center gap-4 px-4 py-3">
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{card.recipientName ?? 'Sin nombre'} <span className="font-mono text-[13px] font-normal text-fg-muted">…{card.code.slice(-4)}</span></p>
                            <p className="text-[13px] text-fg-muted">Vendida el {day(card.createdAt, location.timezone)}{card.createdBy ? ` por ${card.createdBy}` : ''}</p>
                        </div>
                        {card.status === 'void' ? <span className="ro-status">Anulada</span> : <span className="text-right text-sm font-semibold tabular-nums">{money(card.balanceMinor)}{card.balanceMinor < card.initialMinor ? <span className="block text-[13px] font-normal text-fg-muted">de {money(card.initialMinor)}</span> : null}</span>}
                        <RowMenu label="Más acciones de la tarjeta" disabled={card.status === 'void'} items={[{ label: 'Compartir', icon: <IconCopy size={16} stroke={1.8} />, onSelect: () => setSold(card) }, { label: 'Anular', icon: <IconGift size={16} stroke={1.8} />, tone: 'danger', onSelect: () => void voidCard(card) }]} />
                    </li>
                ))}
            </ul>
            {modals}
        </div>
    );
}

function SellGiftCardModal({ location, onClose, onSold }: { location: RestoLocation; onClose: () => void; onSold: (card: RestoGiftCard) => void }) {
    const { keyFor } = useIdempotentKey('gift-card');
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState<RestoGiftCard['saleMethod']>('cash');
    const [recipient, setRecipient] = useState('');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    async function submit(event: FormEvent) {
        event.preventDefault();
        const amountMinor = parseAmount(amount, location.currency) ?? 0;
        if (busy) return;
        if (amountMinor < 1) return setError('Escribe el monto de la tarjeta.');
        setBusy(true);
        setError(null);
        const body = { amountMinor, saleMethod: method, recipientName: recipient.trim() || null, message: message.trim() || null };
        const result = await customersApi.issueGiftCard(location.id, body, keyFor(body));
        setBusy(false);
        if (result.ok) onSold(result.data);
        else setError(result.error.message);
    }
    return (
        <PanelScrollModal open onClose={() => (busy ? undefined : onClose())} title="Vender tarjeta de regalo" size="md">
            <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-5">
                <div><p className="mb-2 text-sm font-medium">Monto</p><MoneyInput value={amount} currency={location.currency} onChange={setAmount} label="Monto de la tarjeta" autoFocus disabled={busy} /></div>
                <div>
                    <p className="mb-2 text-sm font-medium">¿Cómo la pagan?</p>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cómo la pagan">{SALE_METHODS.map((item) => <button key={item.id} type="button" role="radio" aria-checked={method === item.id} className="rt-chip" disabled={busy} onClick={() => setMethod(item.id)}>{item.label}</button>)}</div>
                </div>
                <PanelField label="Para quién es (opcional)"><input className="form-input" value={recipient} maxLength={80} disabled={busy} onChange={(event) => setRecipient(event.target.value)} /></PanelField>
                <PanelField label="Mensaje (opcional)"><input className="form-input" value={message} maxLength={200} disabled={busy} placeholder="¡Feliz cumpleaños!" onChange={(event) => setMessage(event.target.value)} /></PanelField>
                <p className="text-[13px] text-fg-muted">Cuenta como venta cuando se usa, no hoy. {method === 'cash' ? 'El efectivo entra a la caja abierta.' : 'Cobra primero y confirma aquí.'}</p>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                <PanelButton type="submit" variant="primary" className="h-12 w-full" loading={busy}>Crear tarjeta</PanelButton>
            </form>
        </PanelScrollModal>
    );
}

function GiftCardShare({ location, card, money, onClose }: Props & { card: RestoGiftCard; onClose: () => void }) {
    const { toast } = useToast();
    const url = `${window.location.origin}/${location.slug}/regalo/${card.code}`;
    return (
        <PanelScrollModal open onClose={onClose} title="Tarjeta de regalo" size="sm">
            <div className="grid justify-items-center gap-1 py-2 text-center">
                <p className="rt-total">{money(card.balanceMinor)}</p>
                <p className="font-mono text-lg font-semibold tracking-wider">{card.code}</p>
                <p className="mt-2 text-sm text-fg-secondary">Envía el enlace a quien la recibe. Trátalo como dinero: quien tenga el código puede usarlo.</p>
            </div>
            <div className="mt-5 grid gap-2">
                <PanelButton variant="primary" className="h-12 w-full" onClick={() => void navigator.clipboard.writeText(url).then(() => toast('Enlace copiado.', 'success'), () => toast('No pudimos copiar el enlace.', 'error'))}><IconCopy size={18} stroke={1.8} /> Copiar enlace</PanelButton>
                <a href={`https://wa.me/?text=${encodeURIComponent(`Tienes un regalo de ${money(card.balanceMinor)} en ${location.name}: ${url}`)}`} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-12! justify-center"><IconBrandWhatsapp size={18} stroke={1.8} /> Enviar por WhatsApp</a>
            </div>
        </PanelScrollModal>
    );
}

// ── Opiniones ────────────────────────────────────────────────────────────────

export function FeedbackTab({ location }: Pick<Props, 'location'>) {
    const fetcher = useCallback(() => customersApi.feedback(location.id), [location.id]);
    const { data, error, load } = useLoad<RestoFeedbackList>(fetcher);
    const [pendingOnly, setPendingOnly] = useState(false);
    if (!data) return <Loading error={error} onRetry={() => void load()} />;
    if (data.count === 0) return <Empty icon={IconStarFilled} title="Escucha antes que internet" text={location.settings.feedback.enabled ? 'Tus clientes opinan desde el seguimiento de su pedido. Aquí verás cada comentario.' : 'Actívalas en Ajustes y tus clientes podrán opinar desde el seguimiento de su pedido.'} />;
    const items = data.items.filter((item) => !pendingOnly || !item.reviewed);
    return (
        <div className="mt-6 grid grid-cols-1 gap-4">
            <div className="grid grid-cols-2 gap-3 sm:max-w-lg">
                <StatTile label="Promedio" value={data.average?.toLocaleString('es-CL')} hint={`${data.count} ${data.count === 1 ? 'opinión' : 'opiniones'} en 90 días`} />
                <StatTile label="Por revisar" value={data.pending} hint={pendingOnly ? 'Toca para ver todas' : 'Toca para verlas'} tone={data.pending > 0 ? 'accent' : 'default'} active={pendingOnly} onClick={() => setPendingOnly(!pendingOnly)} />
            </div>
            {items.length === 0 ? <p className="ro-empty">Todo revisado.</p> : (
                <ul className="rp-surface rp-list">
                    {items.map((item) => (
                        <li key={item.orderId} className="rp-row flex-row! items-start gap-4 px-4 py-3">
                            <span className="flex w-12 shrink-0 items-center gap-1 text-base font-semibold tabular-nums" aria-label={`${item.rating} de 5`}>{item.rating} <IconStarFilled size={16} className="text-accent-ink" aria-hidden /></span>
                            <div className="min-w-0 flex-1">
                                <p className="text-sm">{item.comment ?? <span className="text-fg-muted">Sin comentario</span>}</p>
                                <p className="mt-0.5 text-[13px] text-fg-muted">Pedido #{item.orderNumber}{item.customerName ? ` · ${item.customerName}` : ''}{item.tableName ? ` · ${item.tableName}` : ''} · {day(item.createdAt, location.timezone)}</p>
                            </div>
                            {item.reviewed ? <span className="text-[13px] text-fg-muted">Revisada</span> : <button type="button" className="rp-text-button shrink-0" onClick={() => void customersApi.reviewFeedback(location.id, item.orderId).then(() => load())}>Marcar revisada</button>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

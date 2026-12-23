'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCash, IconCheck, IconCopy, IconCreditCard, IconDots, IconExternalLink, IconGift, IconQrcode, IconUserDollar } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { FormError, PanelButton, PanelNotice, PanelScrollModal, SkeletonCard, useToast } from '@simple/ui/panel';
import { useLiveOrders } from '@/components/live-orders-context';
import { CHANNEL_LABEL } from '@/components/orders/order-place';
import { AccountPicker } from './account-picker';
import { PointChoice, readTerminal, TerminalWait } from './point-terminal';
import { TableQr } from '@/components/tables/table-qr';
import {
    createIdempotencyKey,
    restoOrderingApi,
    restoTillApi,
    type RestoLocation,
    type RestoOrder,
    type RestoPayment,
    type RestoPaymentMethod,
    type RestoTable,
    type RestoTill,
} from '@/lib/resto-api';
import { ReceiptPanel } from '@/components/fiscal/receipt-panel';
import { enqueueSale } from '@/lib/offline-queue';
import { useIdempotentKey } from '@/lib/use-idempotent-key';
import { amountText, MoneyInput, parseAmount } from './money-input';
import { accountDue, previewCharge } from '@/lib/account';
import { useApproval } from '@/components/approval-context';
import { useResto } from '@/components/resto-context';
import { CustomerBenefits } from './customer-benefits';
import { DiscountModal } from './discount-modal';
import { OpenShiftForm } from './open-shift-form';
import { draftToSplit, NO_SPLIT, SplitPicker, type SplitDraft } from './split-picker';
import { NO_TIP, tipAmount, TipPicker, type TipChoice } from './tip-picker';
import { settingsHref } from '@/lib/navigation';

const SYNC_MS = 4_000;

/** Lo que se cobra aquí; lo de Uber Eats y Rappi ya viene pagado. */
type TillMethod = Exclude<RestoPaymentMethod, 'platform'>;
const METHODS: Array<{ id: TillMethod; label: string; icon: typeof IconCash }> = [
    { id: 'cash', label: 'Efectivo', icon: IconCash },
    { id: 'mercadopago', label: 'Mercado Pago', icon: IconQrcode },
    { id: 'card_manual', label: 'Tarjeta', icon: IconCreditCard },
    { id: 'gift_card', label: 'Regalo', icon: IconGift },
    { id: 'customer_credit', label: 'A cuenta', icon: IconUserDollar },
    { id: 'other', label: 'Otro', icon: IconDots },
];

/** Billetes con los que se suele pagar, por encima del total. */
function cashSuggestions(totalMinor: number, currency: string): number[] {
    const steps = currency === 'CLP' ? [1000, 5000, 10_000, 20_000]
        : currency === 'COP' ? [500_000, 1_000_000, 5_000_000, 10_000_000]
            : currency === 'ARS' ? [100_000, 500_000, 1_000_000, 2_000_000]
                : [500, 1000, 2000, 5000, 10_000];
    const rounded = steps.map((step) => Math.ceil(totalMinor / step) * step).filter((value) => value > totalMinor);
    return [...new Set(rounded)].sort((a, b) => a - b).slice(0, 3);
}

/**
 * Cobro de una cuenta. Los pedidos llegan sin pagar; el monto que manda es siempre
 * el que calcula el servidor con los pedidos elegidos.
 */
export function CheckoutModal({ open, location, orders, table, initialMethod = 'cash', onClose, onTableFreed }: {
    open: boolean;
    location: RestoLocation;
    orders: RestoOrder[];
    table?: RestoTable | null;
    initialMethod?: TillMethod;
    onClose: () => void;
    onTableFreed?: (table: RestoTable) => void;
}) {
    const live = useLiveOrders();
    const { toast } = useToast();
    const { can, state } = useResto();
    const { allows } = useApproval();
    const captureKey = useIdempotentKey('capture-payment');
    const [till, setTill] = useState<RestoTill | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [excluded, setExcluded] = useState<Set<string>>(new Set());
    const [method, setMethod] = useState<TillMethod>(initialMethod);
    const [received, setReceived] = useState('');
    const [split, setSplit] = useState<SplitDraft>(NO_SPLIT);
    const [tip, setTip] = useState<TipChoice>(NO_TIP);
    const [giftCode, setGiftCode] = useState('');
    /** A cuenta: el cliente que queda debiendo. */
    const [debtorId, setDebtorId] = useState<string | null>(null);
    /** Saldo de una tarjeta o cuenta que no alcanza: se ofrece cobrar solo eso. */
    const [giftBalance, setGiftBalance] = useState<number | null>(null);
    const [discounting, setDiscounting] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [link, setLink] = useState<RestoPayment | null>(null);
    /** Con Mercado Pago: la terminal elegida, o null para cobrar con QR. */
    const [terminalId, setTerminalId] = useState<string | null>(null);
    const [done, setDone] = useState<RestoPayment | null>(null);

    const locationId = location.id;
    const currency = location.currency;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: currency as CurrencyCode });

    const loadTill = useCallback(async () => {
        const result = await restoTillApi.till(locationId);
        if (result.ok) {
            setTill(result.data);
            setLoadError(null);
        } else setLoadError(result.error.message);
    }, [locationId]);

    useEffect(() => {
        if (!open) return;
        setTill(null);
        setExcluded(new Set());
        setMethod(initialMethod);
        setReceived('');
        setSplit(NO_SPLIT);
        setTip(NO_TIP);
        setGiftCode('');
        setDebtorId(null);
        setGiftBalance(null);
        setDiscounting(false);
        setError(null);
        setLink(null);
        setTerminalId(readTerminal());
        setDone(null);
        captureKey.reset();
        void loadTill();
    }, [captureKey.reset, initialMethod, loadTill, open]);

    const unpaid = useMemo(() => orders.filter((order) => !order.paidAt && order.status !== 'cancelled' && order.dueMinor > 0).sort((a, b) => a.number - b.number), [orders]);
    const chosen = unpaid.filter((order) => !excluded.has(order.id));
    const due = accountDue(chosen);
    const charge = draftToSplit(split, chosen, due, currency);
    /** Venta de este cobro, sin propina; `total` es lo que paga el cliente. */
    const sale = charge === undefined ? 0 : previewCharge(chosen, charge);
    // Con tarjeta de regalo o a cuenta no hay propina: es solo para consumo.
    const noTip = method === 'gift_card' || method === 'customer_credit';
    const customerId = debtorId ?? orders.find((order) => order.customerId)?.customerId ?? null;
    const tipMinor = noTip ? 0 : tipAmount(tip, sale, currency);
    const total = sale + (tipMinor ?? 0);
    const payable = sale > 0 && tipMinor !== null;
    const chosenIds = chosen.map((order) => order.id).sort().join();
    const watchedIds = link ? link.orders.map((order) => order.id).join() : chosenIds;

    // Mientras esta pantalla está abierta, ella muestra el pago.
    const { watchPayment, refresh, revision } = live;
    useEffect(() => (open && watchedIds ? watchPayment(watchedIds.split(',')) : undefined), [open, watchPayment, watchedIds]);

    const finish = useCallback((payment: RestoPayment) => {
        setLink(null);
        // Primero lo que quedó por pagar: la pantalla siguiente lo muestra.
        setBusy(true);
        void refresh().finally(() => {
            setBusy(false);
            setDone(payment);
        });
    }, [refresh]);

    // La boleta se emite en segundos: se muestra apenas tiene folio.
    const doneId = done?.id ?? null;
    useEffect(() => {
        if (!open || !doneId || !till?.fiscal) return;
        void restoTillApi.till(locationId).then((result) => {
            const fresh = result.ok ? result.data.payments.find((payment) => payment.id === doneId) : null;
            if (fresh) setDone(fresh);
        });
    }, [doneId, locationId, open, revision, till?.fiscal]);

    // La notificación de Mercado Pago llega por el tiempo real; esto cubre que se pierda.
    const linkId = link?.id ?? null;
    useEffect(() => {
        if (!linkId || !open) return;
        let cancelled = false;
        let running = false;
        const check = async () => {
            if (running) return;
            running = true;
            const result = await restoTillApi.syncPayment(locationId, linkId);
            running = false;
            if (cancelled || !result.ok) return;
            if (result.data.status === 'captured') finish(result.data);
            else if (result.data.status !== 'pending') {
                setLink(null);
                setError('El cobro con Mercado Pago no se completó. Inténtalo de nuevo o cobra de otra forma.');
            }
        };
        void check();
        const timer = window.setInterval(() => void check(), SYNC_MS);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [finish, linkId, locationId, open, revision]);

    if (!open) return null;

    const receivedMinor = received.trim() ? parseAmount(received, currency) : null;
    const missing = method === 'cash' && receivedMinor !== null && receivedMinor < total;
    const change = method === 'cash' && receivedMinor !== null && receivedMinor >= total ? receivedMinor - total : null;
    const title = table?.name ?? orders[0]?.table?.name ?? (orders[0] && orders[0].channel !== 'table' ? `${CHANNEL_LABEL[orders[0].channel]} #${orders[0].number}` : null) ?? done?.tableName ?? 'Cuenta';

    async function capture() {
        if (busy || charge === undefined || !payable || method === 'mercadopago') return;
        if (missing) {
            setError('El efectivo recibido no alcanza para el total.');
            return;
        }
        setBusy(true);
        setError(null);
        const body = { orderIds: chosenIds.split(','), split: charge, tipMinor: tipMinor ?? 0, expectedAmountMinor: sale, method, receivedMinor: method === 'cash' ? receivedMinor : null, ...(method === 'gift_card' ? { giftCardCode: giftCode.trim() } : {}), ...(method === 'customer_credit' ? { customerId } : {}) };
        const result = await restoTillApi.capture(locationId, body, captureKey.keyFor(body));
        setBusy(false);
        if (!result.ok && result.error.code === 'network' && method === 'cash' && charge === null && state.status === 'ready') {
            // El efectivo ya está en la mano: se guarda con la misma clave y se registra al volver internet.
            const saved = enqueueSale({
                id: crypto.randomUUID(), userId: state.context.user.id, locationId, createdAt: new Date().toISOString(), title: `Cobro de ${title}`, lines: chosen.map((order) => `Pedido #${order.number}`),
                totalMinor: total, order: null, sent: null, payment: { body: { ...body, method }, key: captureKey.keyFor(body) }, error: null,
            });
            if (saved) {
                captureKey.reset();
                toast(`Cobro guardado sin internet.${change ? ` Vuelto ${money(change)}.` : ''}`, 'success');
                onClose();
                return;
            }
        }
        if (!result.ok) {
            setError(result.error.message);
            const balance = noTip ? Number(result.error.details?.balanceMinor) : 0;
            setGiftBalance(balance > 0 ? balance : null);
            // Alguien más cobró o cerró la caja: se vuelve a leer lo que hay.
            void loadTill();
            void refresh();
            return;
        }
        captureKey.reset();
        finish(result.data);
    }

    async function createLink() {
        if (busy || charge === undefined || !payable) return;
        setBusy(true);
        setError(null);
        const input = { orderIds: chosenIds.split(','), split: charge, tipMinor: tipMinor ?? 0, expectedAmountMinor: sale };
        const result = terminalId
            ? await restoTillApi.chargeTerminal(locationId, { ...input, terminalId }, createIdempotencyKey('terminal'))
            : await restoTillApi.paymentLink(locationId, input, createIdempotencyKey('payment-link'));
        setBusy(false);
        if (!result.ok) {
            setError(result.error.message);
            void refresh();
            return;
        }
        if (result.data.status === 'captured') finish(result.data);
        else setLink(result.data);
    }

    async function copyLink(url: string) {
        try {
            await navigator.clipboard.writeText(url);
            toast('Enlace de pago copiado.', 'success');
        } catch {
            toast('No pudimos copiar el enlace.', 'error');
        }
    }

    async function freeTable(target: RestoTable) {
        setBusy(true);
        const result = await restoOrderingApi.closeTable(locationId, target.id, false, createIdempotencyKey('close-table'));
        setBusy(false);
        if (!result.ok) {
            setError(result.error.message);
            void refresh();
            return;
        }
        void refresh();
        toast(`${target.name} quedó libre.`, 'success');
        if (onTableFreed) onTableFreed(result.data);
        else onClose();
    }

    /** Deja la pantalla lista para la persona siguiente. */
    function chargeNext() {
        setDone(null);
        setReceived('');
        setGiftCode('');
        setGiftBalance(null);
        setMethod((current) => (current === 'gift_card' ? 'cash' : current));
        setTip(NO_TIP);
        setError(null);
        setExcluded(new Set());
        setSplit((current) => ({ ...NO_SPLIT, mode: current.mode === 'people' && current.parts <= 2 ? 'all' : current.mode, parts: Math.max(2, current.parts - 1) }));
    }

    if (discounting) {
        return (
            <DiscountModal
                location={location}
                orders={unpaid}
                title={title}
                money={money}
                onClose={() => setDiscounting(false)}
                onApplied={() => {
                    setDiscounting(false);
                    toast('Descuento actualizado.', 'success');
                    void refresh();
                }}
            />
        );
    }

    const remaining = accountDue(unpaid);
    if (done) {
        const liveTable = table ? live.tables.find((item) => item.id === table.id) ?? table : null;
        const canFree = liveTable?.state === 'paid';
        return (
            <PanelScrollModal open onClose={onClose} title={title} size="md">
                <div className="grid justify-items-center gap-1 py-4 text-center" role="status">
                    <span className="rt-done" aria-hidden><IconCheck size={32} stroke={2.4} /></span>
                    <p className="mt-4 text-sm text-fg-secondary">Cobrado</p>
                    <p className="rt-total">{money(done.amountMinor + done.tipMinor)}</p>
                    {done.tipMinor > 0 ? <p className="text-sm text-fg-secondary">Incluye {money(done.tipMinor)} de propina{done.tipFor ? ` para ${done.tipFor}` : ''}</p> : null}
                    {remaining > 0 ? <p className="rt-change mt-4">Falta cobrar <strong>{money(remaining)}</strong></p> : null}
                    {done.changeMinor ? (
                        <p className="rt-change mt-4">Vuelto <strong>{money(done.changeMinor)}</strong></p>
                    ) : null}
                    {till?.fiscal ? null : <p className="mt-4 text-[13px] text-fg-muted">Este registro no es una boleta.</p>}
                </div>
                {till?.fiscal ? <div className="mb-5"><ReceiptPanel location={location} payment={done} onChange={setDone} /></div> : null}
                {error ? <PanelNotice tone="error" className="mb-4">{error}</PanelNotice> : null}
                <div className="grid gap-2">
                    {remaining > 0 ? <PanelButton variant="primary" className="h-12 w-full" onClick={chargeNext}>Cobrar lo que falta</PanelButton> : null}
                    {canFree && liveTable ? (
                        <PanelButton variant="primary" className="h-12 w-full" loading={busy} onClick={() => void freeTable(liveTable)}>Liberar {liveTable.name}</PanelButton>
                    ) : null}
                    <PanelButton variant={canFree || remaining > 0 ? 'secondary' : 'primary'} className="h-12 w-full" disabled={busy} onClick={onClose}>
                        {canFree ? 'Dejar la mesa ocupada' : remaining > 0 ? 'Cobrar después' : 'Listo'}
                    </PanelButton>
                </div>
            </PanelScrollModal>
        );
    }

    if (link?.terminalId) {
        return (
            <TerminalWait
                locationId={locationId}
                payment={link}
                title={title}
                money={money}
                onClose={onClose}
                onChange={(payment) => {
                    if (payment.status === 'captured') finish(payment);
                    else if (payment.status !== 'pending') setLink(null);
                }}
            />
        );
    }

    if (link?.checkoutUrl) {
        const url = link.checkoutUrl;
        return (
            <PanelScrollModal open onClose={onClose} title={`${title} · Mercado Pago`} size="md">
                <div className="grid justify-items-center gap-1 text-center">
                    <p className="text-sm text-fg-secondary">Total a pagar</p>
                    <p className="rt-total">{money(link.amountMinor + link.tipMinor)}</p>
                    {link.tipMinor > 0 ? <p className="text-sm text-fg-secondary">Incluye {money(link.tipMinor)} de propina</p> : null}
                    <div className="ro-qr-card mt-4 w-full max-w-60">
                        <TableQr value={url} label="Código QR para pagar con Mercado Pago" />
                    </div>
                    <p className="mt-4 max-w-xs text-sm text-fg-secondary">
                        El cliente lo escanea y paga en su teléfono. También le aparece el botón de pago en el seguimiento de su pedido.
                    </p>
                    <p className="rt-waiting mt-3" role="status"><span className="ro-pulse" aria-hidden /> Esperando el pago</p>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-2">
                    <PanelButton variant="secondary" className="h-11" onClick={() => void copyLink(url)}><IconCopy size={16} stroke={1.8} /> Copiar enlace</PanelButton>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-11! justify-center"><IconExternalLink size={16} stroke={1.8} /> Abrir</a>
                </div>
                <div className="mt-3 text-center"><button type="button" className="rp-text-button" onClick={() => setLink(null)}>Cobrar de otra forma</button></div>
            </PanelScrollModal>
        );
    }

    return (
        <PanelScrollModal
            open
            onClose={() => (busy ? undefined : onClose())}
            title={`Cobrar ${title}`}
            size="md"
            footer={till?.shift && unpaid.length > 0 ? (
                <PanelButton
                    variant="primary"
                    className="h-13 w-full text-base"
                    loading={busy}
                    disabled={!payable || missing || (method === 'gift_card' && !giftCode.trim()) || (method === 'customer_credit' && !customerId) || (method === 'mercadopago' && !till.mercadoPagoConnected)}
                    onClick={() => void (method === 'mercadopago' ? createLink() : capture())}
                >
                    {!payable ? 'Elige qué cobrar' : method === 'mercadopago' ? `${terminalId ? 'Enviar a la terminal' : 'Crear QR por'} ${money(total)}` : `Cobrar ${money(total)}`}
                </PanelButton>
            ) : undefined}
        >
            {loadError ? (
                <div>
                    <PanelNotice tone="error">{loadError}</PanelNotice>
                    <PanelButton className="mt-4" variant="secondary" onClick={() => void loadTill()}>Reintentar</PanelButton>
                </div>
            ) : !till ? (
                <div role="status"><span className="sr-only">Cargando la caja…</span><SkeletonCard /></div>
            ) : !till.shift ? (
                <div className="grid gap-5">
                    <div>
                        <p className="font-display text-xl font-semibold tracking-tight">Primero abre la caja</p>
                        <p className="mt-1 text-sm text-fg-secondary">Así cada cobro queda en el turno y al final puedes cuadrar el efectivo.</p>
                    </div>
                    <OpenShiftForm location={location} onOpened={() => void loadTill()} />
                </div>
            ) : unpaid.length === 0 ? (
                <div className="grid gap-4">
                    <PanelNotice tone="neutral">Esta cuenta ya está pagada.</PanelNotice>
                    <PanelButton variant="secondary" className="h-11" onClick={onClose}>Volver</PanelButton>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-6">
                    <div className="text-center">
                        <p className="text-sm text-fg-secondary">Total a cobrar</p>
                        <p className="rt-total" aria-live="polite">{money(total)}</p>
                        {tipMinor ? <p className="text-sm text-fg-secondary">{money(sale)} de consumo + {money(tipMinor)} de propina</p> : sale < due && sale > 0 ? <p className="text-sm text-fg-secondary">de {money(due)} que faltan</p> : null}
                    </div>

                    {split.mode === 'items' ? null : <ul className="rp-surface rp-list" aria-label="Pedidos de la cuenta">
                        {unpaid.map((order) => {
                            const summary = (
                                <>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold">#{order.number}{order.customerName ? ` · ${order.customerName}` : ''}</span>
                                        <span className="block truncate text-[13px] text-fg-secondary">{order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}</span>
                                    </span>
                                    <span className="text-sm font-semibold tabular-nums">{money(order.dueMinor)}</span>
                                </>
                            );
                            // Con varios pedidos se puede cobrar a cada persona lo suyo.
                            return (
                                <li key={order.id}>
                                    {unpaid.length > 1 ? (
                                        <label className="rp-row rt-row cursor-pointer">
                                            <input
                                                type="checkbox"
                                                className="rt-check"
                                                checked={!excluded.has(order.id)}
                                                disabled={busy}
                                                onChange={(event) => setExcluded((current) => {
                                                    const next = new Set(current);
                                                    if (event.target.checked) next.delete(order.id);
                                                    else next.add(order.id);
                                                    return next;
                                                })}
                                            />
                                            {summary}
                                        </label>
                                    ) : <div className="rp-row rt-row">{summary}</div>}
                                </li>
                            );
                        })}
                    </ul>}

                    {split.mode === 'all' ? null : (
                        <SplitPicker draft={split} orders={chosen} dueMinor={due} currency={currency} money={money} disabled={busy} onChange={(draft) => { setSplit(draft); setError(null); }} />
                    )}

                    <div className="-my-2 -ml-2 flex flex-wrap">
                    {split.mode === 'all' ? <button type="button" className="rp-text-button" disabled={busy} onClick={() => setSplit({ ...NO_SPLIT, mode: 'people' })}>Dividir la cuenta</button> : null}
                    {allows('discounts:apply') && unpaid.every((order) => order.paidMinor === 0) ? (
                        <button type="button" className="rp-text-button" disabled={busy} onClick={() => setDiscounting(true)}>{unpaid.some((order) => order.discountMinor > 0) ? 'Cambiar descuento' : 'Descuento o cortesía'}</button>
                    ) : null}
                    </div>

                    {location.flags.customers && can('customers:write') ? <CustomerBenefits location={location} orders={unpaid} money={money} disabled={busy} onChanged={refresh} /> : null}

                    {orders[0]?.channel === 'delivery' || noTip ? null : (
                        <TipPicker value={tip} baseMinor={sale} currency={currency} suggestedPercent={location.settings.tipSuggestionPercent} money={money} disabled={busy} onChange={setTip} />
                    )}

                    <div className="rt-methods" role="radiogroup" aria-label="Medio de pago">
                        {METHODS.filter((item) => (item.id !== 'gift_card' && item.id !== 'customer_credit') || location.flags.customers).map(({ id, label, icon: Icon }) => (
                            <button key={id} type="button" role="radio" aria-checked={method === id} className="rt-method" disabled={busy} onClick={() => { setMethod(id); setError(null); setGiftBalance(null); }}>
                                <Icon size={22} stroke={1.7} aria-hidden />
                                {label}
                            </button>
                        ))}
                    </div>

                    {method === 'cash' ? (
                        <div className="grid gap-3">
                            <div>
                                <p className="mb-2 text-sm font-medium">¿Con cuánto paga?</p>
                                <MoneyInput value={received} currency={currency} onChange={setReceived} label="Efectivo recibido" invalid={missing} disabled={busy} />
                                {missing ? <FormError className="mt-1.5">Faltan {money(total - (receivedMinor ?? 0))}.</FormError> : null}
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" className="rt-chip" disabled={busy} onClick={() => setReceived(amountText(total, currency))}>Justo</button>
                                {cashSuggestions(total, currency).map((value) => (
                                    <button key={value} type="button" className="rt-chip" disabled={busy} onClick={() => setReceived(amountText(value, currency))}>{money(value)}</button>
                                ))}
                            </div>
                            {change ? <p className="rt-change">Vuelto <strong>{money(change)}</strong></p> : null}
                        </div>
                    ) : method === 'mercadopago' ? (
                        till.mercadoPagoConnected ? (
                            <PointChoice locationId={locationId} value={terminalId} disabled={busy} onChange={setTerminalId} />
                        ) : (
                            <PanelNotice tone="neutral">
                                <p>Conecta tu cuenta de Mercado Pago para cobrar con QR o enlace.</p>
                                <Link href={settingsHref('mercadopago')} className="mt-2 inline-block font-semibold underline underline-offset-4">Ir a Ajustes</Link>
                            </PanelNotice>
                        )
                    ) : method === 'customer_credit' ? (
                        <AccountPicker locationId={locationId} value={customerId} totalMinor={total} money={money} disabled={busy} onChange={(id) => { setDebtorId(id); setGiftBalance(null); setError(null); }} />
                    ) : method === 'gift_card' ? (
                        <label className="grid gap-2 text-sm font-medium">Código de la tarjeta<input className="form-input font-mono uppercase tracking-wide" value={giftCode} maxLength={40} autoComplete="off" disabled={busy} onChange={(event) => { setGiftCode(event.target.value); setGiftBalance(null); }} /></label>
                    ) : (
                        <p className="text-sm text-fg-secondary">
                            {method === 'card_manual'
                                ? 'Pasa la tarjeta en tu máquina y confirma aquí cuando el pago esté aprobado. SimpleResto solo deja el registro.'
                                : 'Por ejemplo, una transferencia. Confirma aquí cuando hayas recibido el pago.'}
                        </p>
                    )}

                    {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                    {giftBalance !== null ? <PanelButton variant="secondary" className="h-11 w-full" disabled={busy} onClick={() => { setSplit({ ...NO_SPLIT, mode: 'amount', text: amountText(giftBalance, currency) }); setError(null); setGiftBalance(null); }}>Cobrar solo los {money(giftBalance)} disponibles</PanelButton> : null}
                </div>
            )}
        </PanelScrollModal>
    );
}

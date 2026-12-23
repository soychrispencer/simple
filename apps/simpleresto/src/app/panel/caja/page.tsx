'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IconArrowDownLeft, IconArrowUpRight, IconArrowsExchange, IconCash, IconCashRegister, IconCreditCard, IconDots, IconGift, IconUserDollar, IconMoped, IconQrcode, IconReceipt, IconReceiptRefund, IconRefresh } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelNotice, PanelPageFrame, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { isOpenOrder, useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { orderPlace } from '@/components/orders/order-place';
import { clockLabel, elapsedLabel, useNow } from '@/components/orders/use-now';
import { useApproval } from '@/components/approval-context';
import { useResto } from '@/components/resto-context';
import { CheckoutModal } from '@/components/till/checkout-modal';
import { ReceiptModal, receiptTag, type PaymentWithReceipt } from '@/components/fiscal/receipt-panel';
import { OpenShiftForm } from '@/components/till/open-shift-form';
import { CashMovementModal, CloseShiftModal, differenceLabel } from '@/components/till/shift-modals';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { RowMenu, type RowMenuItem } from '@/components/ui/row-menu';
import { StatTile } from '@/components/ui/stat-tile';
import {
    createIdempotencyKey,
    restoFiscalApi,
    restoTillApi,
    type RestoFiscalDocument,
    type RestoCashMovement,
    type RestoOrder,
    type RestoPayment,
    type RestoPaymentMethod,
    type RestoShift,
    type RestoTill,
} from '@/lib/resto-api';

const METHOD_LABEL: Record<RestoPaymentMethod, string> = { cash: 'Efectivo', card_manual: 'Tarjeta', mercadopago: 'Mercado Pago', other: 'Otro medio', gift_card: 'Tarjeta de regalo', platform: 'App de delivery', customer_credit: 'A cuenta' };
const METHOD_ICON: Record<RestoPaymentMethod, typeof IconCash> = { cash: IconCash, card_manual: IconCreditCard, mercadopago: IconQrcode, other: IconDots, customer_credit: IconUserDollar, gift_card: IconGift, platform: IconMoped };

/** Una cuenta por cobrar: todo lo que debe una mesa. */
type Account = { key: string; title: string; tableId: string | null; orders: RestoOrder[]; total: number; since: string; served: boolean };
type Charging = { orderIds: string[]; tableId: string | null; method: Exclude<RestoPaymentMethod, 'platform'> };
type Entry = { at: string; payment?: RestoPayment; movement?: RestoCashMovement };

function dayLabel(iso: string, timezone: string): string {
    return new Intl.DateTimeFormat('es-CL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: timezone }).format(new Date(iso));
}

export default function CajaPage() {
    const { activeLocation, can } = useResto();
    const { allows, approve } = useApproval();
    const live = useLiveOrders();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const now = useNow();
    const [till, setTill] = useState<RestoTill | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [history, setHistory] = useState<RestoShift[]>([]);
    const [charging, setCharging] = useState<Charging | null>(null);
    const [closing, setClosing] = useState(false);
    const [moving, setMoving] = useState(false);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [receiptOf, setReceiptOf] = useState<PaymentWithReceipt | null>(null);
    const [receiptIssues, setReceiptIssues] = useState<Array<RestoFiscalDocument & { paymentId: string }>>([]);

    const locationId = activeLocation?.id ?? null;
    const seesHistory = can('sales:read');
    const shiftId = till?.shift?.id ?? null;

    const load = useCallback(async () => {
        if (!locationId) return;
        const result = await restoTillApi.till(locationId);
        if (!result.ok) {
            setError(result.error.message);
            return;
        }
        setError(null);
        setTill(result.data);
        if (!result.data.fiscal) return;
        const issues = await restoFiscalApi.issues(locationId);
        if (issues.ok) setReceiptIssues(issues.data);
    }, [locationId]);

    // Cada cambio en vivo (pedido, cobro o turno) vuelve a leer la caja.
    useEffect(() => void load(), [load, live.revision]);
    useEffect(() => {
        if (!locationId || !seesHistory) return;
        let cancelled = false;
        void restoTillApi.closedShifts(locationId).then((result) => {
            if (!cancelled && result.ok) setHistory(result.data);
        });
        return () => {
            cancelled = true;
        };
    }, [locationId, seesHistory, shiftId]);

    const accounts = useMemo<Account[]>(() => {
        const byKey = new Map<string, Account>();
        for (const order of live.orders) {
            if (!isOpenOrder(order) || order.dueMinor === 0) continue;
            const key = order.table?.id ?? order.id;
            const account = byKey.get(key) ?? { key, title: order.table?.name ?? `${orderPlace(order)} #${order.number}`, tableId: order.table?.id ?? null, orders: [], total: 0, since: order.placedAt, served: true };
            account.orders.push(order);
            account.total += order.dueMinor;
            account.served = account.served && order.status === 'served';
            if (order.placedAt < account.since) account.since = order.placedAt;
            byKey.set(key, account);
        }
        // Primero las que ya terminaron de recibir sus platos; luego, las que llevan más tiempo.
        return [...byKey.values()].sort((a, b) => Number(b.served) - Number(a.served) || a.since.localeCompare(b.since));
    }, [live.orders]);

    if (!activeLocation) return null;
    const location = activeLocation;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const canCharge = can('payments:capture');
    const canShift = can('shift:manage');
    const shift = till?.shift ?? null;
    const owed = accounts.reduce((sum, account) => sum + account.total, 0);
    const review = till?.payments.filter((payment) => payment.needsReview) ?? [];
    const waiting = till?.payments.filter((payment) => payment.status === 'pending') ?? [];
    const entries: Entry[] = till ? [
        ...till.payments.filter((payment) => payment.status !== 'pending').map((payment) => ({ at: payment.capturedAt ?? payment.createdAt, payment })),
        ...till.movements.map((movement) => ({ at: movement.createdAt, movement })),
    ].sort((a, b) => b.at.localeCompare(a.at)) : [];

    async function refund(payment: RestoPayment) {
        const accepted = await confirm({
            title: `¿Anular el cobro de ${money(payment.amountMinor + payment.tipMinor)}?`,
            message: payment.method === 'cash'
                ? 'Devuelve el efectivo al cliente. El cobro queda anulado y la cuenta vuelve a estar por cobrar.'
                : 'SimpleResto solo anula el registro: si hubo un pago, devuélvelo en tu máquina o tu banco.',
            confirmLabel: 'Anular cobro',
            tone: 'danger',
        });
        if (!accepted) return;
        setPendingId(payment.id);
        const result = await approve('orders:cancel', 'Autorizar devolución', (pin) => restoTillApi.refund(location.id, payment.id, createIdempotencyKey('refund-payment'), pin));
        setPendingId(null);
        if (!result) return;
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        toast('Cobro anulado.', 'success');
        void live.refresh();
    }

    const placeOf = (payment: RestoPayment) => {
        const order = live.orders.find((item) => item.id === payment.orders[0]?.id);
        return order ? orderPlace(order) : 'Cobro';
    };

    function paymentActions(payment: RestoPayment): RowMenuItem[] {
        const orders = payment.orders.map(({ id }) => live.orders.find((order) => order.id === id));
        const chargeable = orders.every((order) => order && order.dueMinor > 0 && order.status !== 'cancelled');
        const tag = receiptTag(payment.fiscal);
        return [
            ...(canCharge && (tag || (till?.fiscal && payment.status === 'captured' && payment.amountMinor > 0)) ? [{
                label: tag ? 'Ver boleta' : 'Emitir boleta',
                icon: <IconReceipt size={16} stroke={1.8} />,
                onSelect: () => setReceiptOf(payment),
            }] : []),
            ...(payment.status === 'refunded' && chargeable && canCharge && shift ? [{
                label: 'Cobrar de nuevo',
                icon: <IconRefresh size={16} stroke={1.8} />,
                onSelect: () => setCharging({ orderIds: payment.orders.map(({ id }) => id), tableId: null, method: 'cash' as const }),
            }] : []),
            ...(payment.status === 'captured' && payment.method !== 'mercadopago' && allows('orders:cancel') && shift ? [{
                label: 'Anular cobro',
                icon: <IconReceiptRefund size={16} stroke={1.8} />,
                tone: 'danger' as const,
                onSelect: () => void refund(payment),
            }] : []),
        ];
    }

    const header = (
        <RestoPageHeader
            title="Caja"
            description={shift
                ? <>Abierta {elapsedLabel(shift.openedAt, now)}{shift.openedBy ? ` por ${shift.openedBy}` : ''}, con {money(shift.openingFloatMinor)} de inicio.</>
                : 'Cobra las cuentas del salón y cuadra el efectivo al final del turno.'}
            actions={shift && canShift ? (
                <>
                    <LiveIndicator />
                    <button type="button" className="rp-ghost-link" onClick={() => setMoving(true)}><IconArrowsExchange size={16} stroke={1.8} /> Mover efectivo</button>
                    <PanelButton variant="secondary" className="h-11 px-4" onClick={() => setClosing(true)}>Cerrar caja</PanelButton>
                </>
            ) : <LiveIndicator />}
        />
    );

    if (!till) {
        return (
            <PanelPageFrame>
                {header}
                {error ? (
                    <>
                        <PanelNotice tone="error" className="mt-8">{error}</PanelNotice>
                        <PanelButton className="mt-4" variant="secondary" onClick={() => void load()}>Reintentar</PanelButton>
                    </>
                ) : (
                    <div className="mt-8" role="status" aria-live="polite"><span className="sr-only">Cargando la caja…</span><SkeletonList /></div>
                )}
            </PanelPageFrame>
        );
    }

    return (
        <PanelPageFrame>
            {header}

            {review.length > 0 ? (
                <PanelNotice tone="warning" className="mt-8">
                    <p className="font-semibold">{review.length === 1 ? 'Hay un pago por revisar' : `Hay ${review.length} pagos por revisar`}</p>
                    <p className="mt-1 text-sm">
                        Llegó por Mercado Pago cuando la cuenta ya estaba pagada o el pedido anulado: {review.map((payment) => `${money(payment.amountMinor)}${payment.tableName ? ` de ${payment.tableName}` : ''}`).join(', ')}. Si corresponde, devuélvelo desde tu cuenta de Mercado Pago.
                    </p>
                </PanelNotice>
            ) : null}

            {receiptIssues.length > 0 ? (
                <PanelNotice tone="warning" className="mt-8">
                    <p className="font-semibold">{receiptIssues.length === 1 ? 'Hay una boleta con problemas' : `Hay ${receiptIssues.length} documentos con problemas`}</p>
                    <p className="mt-1 text-sm">{receiptIssues[0].lastError}</p>
                    <PanelButton variant="secondary" className="mt-3 h-10 px-4" onClick={() => setReceiptOf({ id: receiptIssues[0].paymentId, fiscal: [receiptIssues[0]] })}>Resolver</PanelButton>
                </PanelNotice>
            ) : null}

            {shift ? (
                <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <StatTile label="Cobrado en el turno" value={<span className="text-[1.5rem]">{money(shift.salesMinor)}</span>} hint={`${shift.paymentCount} ${shift.paymentCount === 1 ? 'cobro' : 'cobros'}`} tone="accent" />
                    <StatTile label="Efectivo en caja" value={<span className="text-[1.5rem]">{money(shift.expectedCashMinor)}</span>} hint="Lo que debería haber" />
                    <StatTile label="Mercado Pago" value={<span className="text-[1.5rem]">{money(shift.byMethod.mercadopago)}</span>} hint={waiting.length > 0 ? `${waiting.length} esperando pago` : 'Directo a tu cuenta'} />
                    <StatTile label="Tarjeta y otros" value={<span className="text-[1.5rem]">{money(shift.byMethod.card_manual + shift.byMethod.other)}</span>} hint={shift.byMethod.platform > 0 ? `Aparte, ${money(shift.byMethod.platform)} por apps` : 'Registrados a mano'} />
                </div>
            ) : (
                <section className="rp-surface rt-open mt-8 grid overflow-hidden md:grid-cols-2">
                    <div className="rp-setup-hero flex flex-col justify-center gap-3 p-6 sm:p-8">
                        <span className="rp-empty-icon"><IconCashRegister size={28} stroke={1.6} /></span>
                        <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight">La caja está cerrada</h2>
                        <p className="max-w-sm text-sm text-fg-secondary">Ábrela para empezar a cobrar. Cada cobro queda en el turno y al cerrar sabes si el efectivo cuadra.</p>
                    </div>
                    <div className="p-6 sm:p-8">
                        {canShift
                            ? <OpenShiftForm location={location} onOpened={() => { toast('Caja abierta.', 'success'); void live.refresh(); }} />
                            : <p className="text-sm text-fg-secondary">Pide a quien administra el local que abra la caja.</p>}
                    </div>
                </section>
            )}

            {shift && shift.tipsMinor > 0 ? (
                <section className="rp-surface mt-3 flex flex-wrap items-center gap-x-8 gap-y-2 px-5 py-4 text-sm" aria-label="Propinas del turno">
                    <p className="font-semibold">Propinas <span className="ml-1 tabular-nums">{money(shift.tipsMinor)}</span></p>
                    {shift.tipsByPerson.map((person) => <p key={person.name ?? 'sin-persona'} className="text-fg-secondary">{person.name ?? 'Sin asignar'} <span className="tabular-nums">{money(person.totalMinor)}</span></p>)}
                    <p className="text-[13px] text-fg-muted">No se suman a la venta.</p>
                </section>
            ) : null}

            <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                <section aria-labelledby="por-cobrar">
                    <h2 id="por-cobrar" className="mb-3 flex items-baseline justify-between gap-3 font-display text-lg font-semibold tracking-tight">
                        Por cobrar
                        {owed > 0 ? <span className="text-sm tabular-nums text-fg-secondary">{money(owed)}</span> : null}
                    </h2>
                    {accounts.length === 0 ? (
                        <p className="rp-surface rp-dashed px-5 py-8 text-center text-sm text-fg-muted">No hay cuentas pendientes. Los pedidos sin pagar aparecen aquí.</p>
                    ) : (
                        <ul className="grid gap-3">
                            {accounts.map((account) => {
                                const link = waiting.find((payment) => payment.orders.some(({ id }) => account.orders.some((order) => order.id === id)));
                                return (
                                    <li key={account.key} className="rp-surface rt-account" data-ready={account.served}>
                                        <div className="min-w-0 flex-1">
                                            <p className="flex flex-wrap items-center gap-2">
                                                <span className="font-display text-lg font-semibold tracking-tight">{account.title}</span>
                                                <span className="ro-status" data-tone={link ? 'info' : account.served ? 'accent' : 'muted'}>{link ? 'Esperando pago' : account.served ? 'Por cobrar' : 'En curso'}</span>
                                            </p>
                                            <p className="mt-1 truncate text-[13px] text-fg-muted">
                                                {account.orders.map((order) => `#${order.number}`).sort().join(', ')} · {elapsedLabel(account.since, now)}
                                            </p>
                                        </div>
                                        <span className="text-lg font-semibold tabular-nums">{money(account.total)}</span>
                                        {canCharge ? (
                                            <PanelButton
                                                variant={account.served ? 'primary' : 'secondary'}
                                                className="h-11 px-5"
                                                onClick={() => setCharging({ orderIds: account.orders.map((order) => order.id), tableId: account.tableId, method: link ? 'mercadopago' : 'cash' })}
                                            >
                                                Cobrar
                                            </PanelButton>
                                        ) : null}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                <section aria-labelledby="movimientos" className="min-w-0">
                    <h2 id="movimientos" className="mb-3 font-display text-lg font-semibold tracking-tight">Movimientos</h2>
                    {entries.length === 0 ? (
                        <p className="rp-surface rp-dashed px-5 py-8 text-center text-sm text-fg-muted">{shift ? 'Aún no hay cobros en este turno.' : 'Aquí verás los cobros del turno.'}</p>
                    ) : (
                        <ul className="rp-surface rp-list rt-entries">
                            {entries.map(({ at, payment, movement }) => {
                                if (movement) {
                                    const Icon = movement.kind === 'in' ? IconArrowDownLeft : IconArrowUpRight;
                                    return (
                                        <li key={movement.id} className="rp-row rt-row">
                                            <span className="rt-entry-icon"><Icon size={18} stroke={1.8} aria-hidden /></span>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-sm font-semibold">{movement.reason}</p>
                                                <p className="truncate text-[13px] text-fg-muted">{movement.kind === 'in' ? 'Entrada' : 'Retiro'} · {clockLabel(at, location.timezone)}</p>
                                            </div>
                                            <span className="text-sm font-semibold tabular-nums">{movement.kind === 'in' ? '+' : '−'}{money(movement.amountMinor)}</span>
                                        </li>
                                    );
                                }
                                if (!payment) return null;
                                const Icon = METHOD_ICON[payment.method];
                                const refunded = payment.status === 'refunded';
                                const actions = paymentActions(payment);
                                const receipt = receiptTag(payment.fiscal);
                                return (
                                    <li key={payment.id} className="rp-row rt-row" data-busy={pendingId === payment.id}>
                                        <span className="rt-entry-icon"><Icon size={18} stroke={1.8} aria-hidden /></span>
                                        <div className="min-w-0 flex-1">
                                            <p className="flex items-center gap-2 text-sm font-semibold">
                                                <span className="truncate">{payment.tableName ?? placeOf(payment)} · {payment.orders.map(({ number }) => `#${number}`).join(', ')}</span>
                                                {refunded ? <span className="ro-status" data-tone="danger">Anulado</span> : payment.needsReview ? <span className="ro-status" data-tone="accent">Revisar</span> : null}
                                            </p>
                                            <p className="truncate text-[13px] text-fg-muted">{METHOD_LABEL[payment.method]} · {clockLabel(at, location.timezone)}{payment.createdBy ? ` · ${payment.createdBy}` : ''}{payment.tipMinor > 0 ? ` · propina ${money(payment.tipMinor)}` : ''}{receipt ? ` · ${receipt.label}` : ''}</p>
                                        </div>
                                        <span className={`text-sm font-semibold tabular-nums ${refunded ? 'text-fg-muted line-through' : ''}`}>{money(payment.amountMinor)}</span>
                                        <RowMenu label={`Más acciones para el cobro de ${money(payment.amountMinor)}`} disabled={pendingId !== null} items={actions} />
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </div>

            {seesHistory && history.length > 0 ? (
                <section className="mt-10" aria-labelledby="cierres">
                    <h2 id="cierres" className="mb-3 font-display text-lg font-semibold tracking-tight">Cierres anteriores</h2>
                    <ul className="rp-surface rp-list">
                        {history.map((item) => (
                            <li key={item.id} className="rp-row rt-row flex-wrap">
                                <div className="min-w-0 flex-1 basis-48">
                                    <p className="text-sm font-semibold">{dayLabel(item.closedAt ?? item.openedAt, location.timezone)}</p>
                                    <p className="truncate text-[13px] text-fg-muted">{item.closedBy ? `Cerró ${item.closedBy}` : 'Cerrada'}{item.closingNote ? ` · ${item.closingNote}` : ''}</p>
                                </div>
                                <span className="ro-status" data-tone={item.differenceMinor === 0 ? 'success' : 'danger'}>{differenceLabel(item.differenceMinor ?? 0, money)}</span>
                                <span className="text-sm font-semibold tabular-nums">{money(item.salesMinor)}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}

            <CheckoutModal
                open={charging !== null}
                location={location}
                orders={live.orders.filter((order) => charging?.orderIds.includes(order.id))}
                table={live.tables.find((table) => table.id === charging?.tableId) ?? null}
                initialMethod={charging?.method}
                onClose={() => setCharging(null)}
            />
            {shift ? (
                <CloseShiftModal
                    open={closing}
                    location={location}
                    shift={shift}
                    unpaidAccounts={accounts.length}
                    onClose={() => setClosing(false)}
                    onClosed={(closed) => {
                        setClosing(false);
                        toast(`Caja cerrada. ${differenceLabel(closed.differenceMinor ?? 0, money)}.`, closed.differenceMinor === 0 ? 'success' : 'info');
                        void live.refresh();
                    }}
                />
            ) : null}
            {receiptOf ? (
                <ReceiptModal
                    location={location}
                    payment={till.payments.find((payment) => payment.id === receiptOf.id) ?? receiptOf}
                    title="Boleta electrónica"
                    onChange={(payment) => { setReceiptOf(payment); void load(); }}
                    onClose={() => setReceiptOf(null)}
                />
            ) : null}
            <CashMovementModal
                open={moving}
                location={location}
                onClose={() => setMoving(false)}
                onRecorded={() => {
                    setMoving(false);
                    toast('Movimiento registrado.', 'success');
                    void live.refresh();
                }}
            />
        </PanelPageFrame>
    );
}

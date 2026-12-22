'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconMapPin, IconPlus, IconX } from '@tabler/icons-react';
import { FeedbackCard, LoyaltyCard } from '@/components/guest/after-meal';
import { money } from '@/components/public-menu/menu-browser';
import { CHANNEL_LABEL } from '@/components/orders/order-place';
import { BillSheet } from '@/components/guest/bill-sheet';
import { TableCalls } from '@/components/guest/table-calls';
import { guestKey } from '@/lib/guest-key';
import { useLanguage } from '@/lib/i18n';
import { restoPublicApi, type PublicOrder, type RestoOrderStatus } from '@/lib/resto-api';
import { readOrderTableToken } from './use-order-cart';

const POLL_MS = 5_000;
const STEPS = ['Enviado', 'Preparando', 'Listo', 'Entregado'] as const;

const COPY: Record<RestoOrderStatus, { title: string; description: string; step: number }> = {
    received: { title: 'Pedido enviado', description: 'El local ya lo recibió. Te avisamos aquí cuando lo tomen.', step: 0 },
    preparing: { title: 'Lo están preparando', description: 'El local tomó tu pedido.', step: 1 },
    ready: { title: 'Tu pedido está listo', description: 'En un momento llega a tu mesa.', step: 2 },
    served: { title: 'Pedido entregado', description: 'Que lo disfrutes.', step: 3 },
    closed: { title: '¡Gracias por tu visita!', description: 'Este pedido ya está cerrado.', step: 3 },
    cancelled: { title: 'Pedido anulado', description: 'El local anuló este pedido. Si tienes dudas, consulta al personal.', step: -1 },
};

const PICKUP_STEPS = ['Enviado', 'Preparando', 'Listo', 'Retirado'] as const;
const DELIVERY_STEPS = ['Enviado', 'Preparando', 'En camino', 'Entregado'] as const;

/** En un despacho manda el repartidor: "listo" en la cocina no es "listo" para el cliente. */
function deliveryCopy(order: PublicOrder): { title: string; description: string; step: number } {
    const status = order.delivery?.status;
    if (status === 'delivered') return { title: 'Pedido entregado', description: 'Que lo disfrutes.', step: 3 };
    if (status === 'pickup_complete' || status === 'dropoff') return { title: 'Va en camino', description: 'El repartidor ya tiene tu pedido.', step: 2 };
    if (status === 'returned') return { title: 'No pudimos entregarlo', description: 'El pedido volvió al local. Contáctalos para coordinar.', step: 1 };
    if (status === 'pending') return { title: 'Buscando repartidor', description: 'Apenas uno tome tu pedido, verás aquí quién lo lleva.', step: 1 };
    if (status === 'pickup') return { title: 'Un repartidor va por tu pedido', description: 'Lo retira en el local y sale hacia tu dirección.', step: 1 };
    if (order.status === 'served' || order.status === 'closed') return { title: 'Pedido entregado', description: 'Que lo disfrutes.', step: 3 };
    if (order.status === 'ready') return { title: 'Tu pedido está listo', description: 'El local está coordinando el despacho.', step: 1 };
    return COPY[order.status];
}

const isFinal = (status: RestoOrderStatus) => status === 'closed' || status === 'cancelled';

export function OrderTracking({ initialOrder }: { initialOrder: PublicOrder }) {
    const { t, language } = useLanguage();
    const [order, setOrder] = useState(initialOrder);
    const [billing, setBilling] = useState(false);
    const [offline, setOffline] = useState(false);
    const [tableToken, setTableToken] = useState<string | null>(null);
    useEffect(() => setTableToken(readOrderTableToken(initialOrder.trackingToken)), [initialOrder.trackingToken]);
    const [paying, setPaying] = useState(false);
    const [payError, setPayError] = useState<string | null>(null);
    // Mercado Pago devuelve al cliente aquí: se confirma el pago sin esperar su aviso.
    useEffect(() => {
        const url = new URL(window.location.href);
        if (!['payment_id', 'collection_id', 'preference_id'].some((key) => url.searchParams.has(key))) return;
        window.history.replaceState(null, '', url.pathname);
        void restoPublicApi.syncPayment(initialOrder.trackingToken).then((result) => {
            if (result.ok) setOrder(result.data);
        });
    }, [initialOrder.trackingToken]);
    const final = isFinal(order.status);
    const paid = order.payment?.status === 'paid';

    useEffect(() => {
        if (final) return;
        let cancelled = false;
        let running = false;
        const check = async () => {
            if (running || document.hidden) return;
            running = true;
            const result = await restoPublicApi.order(initialOrder.trackingToken);
            running = false;
            if (cancelled) return;
            setOffline(!result.ok);
            if (result.ok) setOrder(result.data);
        };
        const timer = window.setInterval(() => void check(), POLL_MS);
        const onVisible = () => void check();
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [final, initialOrder.trackingToken]);

    const cancelled = order.status === 'cancelled';
    /** Lo que falta: la cuenta puede estar pagándose por partes. */
    const due = Math.max(0, order.totalMinor - order.paidMinor);
    const isDelivery = order.channel === 'delivery';
    const isPickup = order.channel === 'takeaway';
    const pickupTime = useMemo(() => (order.scheduledFor
        ? new Intl.DateTimeFormat({ es: 'es-CL', en: 'en-GB', pt: 'pt-BR' }[language], { weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(order.scheduledFor))
        : null), [language, order.scheduledFor]);
    const copy = isDelivery && !cancelled ? deliveryCopy(order)
        : isPickup && order.status === 'ready' ? { ...COPY.ready, description: 'Ya puedes pasar a retirarlo.' } : COPY[order.status];
    const steps = isDelivery ? DELIVERY_STEPS : isPickup ? PICKUP_STEPS : STEPS;
    const payable = !cancelled && !paid && Boolean(order.payment?.canPayOnline);
    const canPay = isDelivery && payable;
    const canPayBill = !isDelivery && payable;
    const checkoutUrl = !cancelled && !isDelivery && !canPayBill ? order.payment?.checkoutUrl ?? null : null;
    const checkoutAmount = order.payment?.checkoutAmountMinor ?? due;

    /** El enlace se pide al tocar: así siempre está vigente y, si ya pagó, se descubre aquí. */
    async function payOnline() {
        if (paying) return;
        setPaying(true);
        setPayError(null);
        const result = await restoPublicApi.paymentLink(order.trackingToken, { guestKey: guestKey(), split: null, tipMinor: 0 });
        if (result.ok && result.data.checkoutUrl) {
            window.location.assign(result.data.checkoutUrl);
            return;
        }
        setPaying(false);
        if (result.ok) setOrder(result.data.order);
        else setPayError(result.error.message);
    }

    const payHint = paid ? t('Tu pago quedó registrado.')
        : isDelivery ? (canPay ? 'El repartidor no recibe pagos.' : order.payment ? 'El local te contactará para coordinar el pago.' : 'Coordina el pago con el local.')
            : checkoutUrl || canPayBill ? t('También puedes pagar en el local.') : t('Pagas en el local.');

    return (
        <div className="mx-auto w-full max-w-lg px-5 pb-16 sm:px-8">
            <section className="pt-10 text-center" aria-live="polite">
                <span className="rm-track-icon" data-status={order.status}>
                    {cancelled ? <IconX size={30} stroke={2} aria-hidden /> : <IconCheck size={30} stroke={2} aria-hidden />}
                </span>
                <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{t(copy.title)}</h1>
                <p className="mx-auto mt-2 max-w-xs text-[15px] text-fg-secondary">{t(copy.description)}</p>
                {pickupTime && !final ? <p className="mt-3 text-[15px] font-semibold" suppressHydrationWarning>{t('Retiras {when}', { when: pickupTime })}</p> : null}
            </section>

            {!cancelled ? (
                <ol className="rm-steps mt-8" aria-label="Avance del pedido">
                    {steps.map((step, index) => (
                        <li key={step} data-done={index <= copy.step} aria-current={index === copy.step ? 'step' : undefined}>{t(step)}</li>
                    ))}
                </ol>
            ) : null}
            {canPayBill ? (
                <section className="rm-ticket mt-8 text-center">
                    <p className="text-sm text-fg-secondary">{order.tableName ? t('Paga aquí toda la cuenta o solo tu parte.') : t('Falta pagar')}</p>
                    {order.tableName ? null : <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{money(due, order.currency)}</p>}
                    <button type="button" className="rm-cta mt-4 w-full justify-center" onClick={() => setBilling(true)}>{t('Pagar la cuenta')}</button>
                </section>
            ) : null}
            {order.calls && tableToken && !final ? <div className="mt-4"><TableCalls tableToken={tableToken} /></div> : null}
            {canPay ? (
                <section className="rm-ticket mt-8 text-center">
                    <p className="text-sm text-fg-secondary">Total a pagar</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{money(due, order.currency)}</p>
                    <button type="button" className="rm-cta mt-5 w-full justify-center" onClick={() => void payOnline()} disabled={paying} aria-busy={paying}>{paying ? 'Abriendo Mercado Pago…' : 'Pagar con Mercado Pago'}</button>
                    {payError ? <p role="alert" className="mt-3 text-sm font-medium text-(--color-error)">{payError}</p> : null}
                    <p className="mt-3 text-xs text-fg-muted">El despacho sale cuando el pago está confirmado.</p>
                </section>
            ) : null}
            {order.delivery && !cancelled ? (
                <section className="rm-place mt-4">
                    <IconMapPin size={20} stroke={1.8} aria-hidden className="mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-semibold">{order.delivery.address}</p>
                        {/* La hora se escribe con la zona del teléfono, que el servidor no conoce. */}
                        <p className="text-sm text-fg-secondary" suppressHydrationWarning>
                            {order.delivery.courierName ? `Lo lleva ${order.delivery.courierName}` : 'Aún sin repartidor'}
                            {order.delivery.dropoffEta && order.delivery.status !== 'delivered' ? ` · llega cerca de las ${new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(order.delivery.dropoffEta))}` : ''}
                        </p>
                    </div>
                    {order.delivery.trackingUrl && order.delivery.status !== 'delivered' ? (
                        <a href={order.delivery.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center text-sm font-semibold underline underline-offset-4">Ver mapa</a>
                    ) : null}
                </section>
            ) : null}
            {checkoutUrl ? (
                <section className="rm-ticket mt-8 text-center">
                    <p className="text-sm text-fg-secondary">{checkoutAmount === due ? 'Total a pagar' : 'Lo que cobra este enlace'}</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{money(checkoutAmount, order.currency)}</p>
                    <a href={checkoutUrl} className="rm-cta mt-5 w-full">Pagar con Mercado Pago</a>
                    <p className="mt-3 text-xs text-fg-muted">Pagas en Mercado Pago y vuelves a esta página.</p>
                </section>
            ) : null}
            {offline ? <p role="status" className="mt-4 text-center text-sm text-fg-muted">{t('Sin conexión. Seguimos intentando actualizar.')}</p> : null}

            <section className="rm-ticket mt-8">
                <div className="flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-xl font-semibold tracking-tight tabular-nums">{t('Pedido #{n}', { n: order.number })}</h2>
                    <span className="flex items-center gap-2 text-sm text-fg-secondary">
                        {paid ? <span className="ro-status" data-tone="success">{t('Pagado')}</span> : null}
                        {isDelivery ? t('A domicilio') : isPickup ? t('Retirar en el local') : order.tableName ?? CHANNEL_LABEL[order.channel]}
                    </span>
                </div>
                <ul className="mt-5 grid gap-4">
                    {order.items.map((item) => (
                        <li key={item.id} className="flex items-start gap-3">
                            <span className="ro-qty">{item.quantity}</span>
                            <div className="min-w-0 flex-1">
                                <p className="text-[15px] font-medium">{item.name}</p>
                                {item.modifiers.length > 0 ? <p className="text-sm text-fg-secondary">{item.modifiers.map((modifier) => modifier.option).join(', ')}</p> : null}
                                {item.note ? <p className="ro-note text-sm">{item.note}</p> : null}
                            </div>
                            <span className="text-[15px] tabular-nums">{money(item.lineTotalMinor, order.currency)}</span>
                        </li>
                    ))}
                </ul>
                {order.note ? <p className="ro-order-note mt-5 text-sm">{order.note}</p> : null}
                <dl className="mt-5 grid gap-1.5 border-t border-border pt-4 text-sm">
                    {!order.pricesIncludeTax ? (
                        <>
                            <div className="flex justify-between text-fg-secondary"><dt>Subtotal</dt><dd className="tabular-nums">{money(order.subtotalMinor, order.currency)}</dd></div>
                            <div className="flex justify-between text-fg-secondary"><dt>Impuestos</dt><dd className="tabular-nums">{money(order.taxMinor, order.currency)}</dd></div>
                        </>
                    ) : null}
                    {isDelivery ? (
                        <>
                            {order.pricesIncludeTax ? <div className="flex justify-between text-fg-secondary"><dt>Productos</dt><dd className="tabular-nums">{money(order.subtotalMinor, order.currency)}</dd></div> : null}
                            <div className="flex justify-between text-fg-secondary"><dt>Despacho</dt><dd className="tabular-nums">{money(order.deliveryFeeMinor, order.currency)}</dd></div>
                        </>
                    ) : null}
                    {order.discountMinor > 0 ? <div className="flex justify-between text-fg-secondary"><dt>{t('Descuento')}</dt><dd className="tabular-nums">−{money(order.discountMinor, order.currency)}</dd></div> : null}
                    <div className="flex items-baseline justify-between text-base font-semibold"><dt>Total</dt><dd className="text-lg tabular-nums">{money(order.totalMinor, order.currency)}</dd></div>
                    {order.paidMinor > 0 && due > 0 ? <div className="flex justify-between text-fg-secondary"><dt>{t('Falta pagar')}</dt><dd className="tabular-nums">{money(due, order.currency)}</dd></div> : null}
                </dl>
                <p className="mt-3 text-xs text-fg-muted">{payHint} {t('Este resumen no es una boleta.')}</p>
                {order.receipts.map((receipt) => (
                    <Link key={receipt.token} href={`/${order.location.slug}/boleta/${receipt.token}`} className="mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-border pt-3 text-sm font-semibold">
                        <span>{t(receipt.kind === 'receipt' ? 'Boleta N.º {n}' : 'Nota de crédito N.º {n}', { n: receipt.folio })}</span>
                        <span className="underline underline-offset-4">{t('Ver')}</span>
                    </Link>
                ))}
            </section>

            {cancelled ? null : <LoyaltyCard order={order} onChange={setOrder} />}
            {cancelled ? null : <FeedbackCard order={order} onChange={setOrder} />}

            {tableToken ? (
                <Link href={`/${order.location.slug}/mesa/${tableToken}`} className="rm-cta mt-6 w-full justify-center">
                    <IconPlus size={18} stroke={2} aria-hidden /> {t('Pedir más')}
                </Link>
            ) : null}
            {billing ? <BillSheet trackingToken={order.trackingToken} onPaid={(next) => { setOrder(next); setBilling(false); }} onClose={() => setBilling(false)} /> : null}
        </div>
    );
}

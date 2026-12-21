'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconCheck, IconPlus, IconX } from '@tabler/icons-react';
import { money } from '@/components/public-menu/menu-browser';
import { restoPublicApi, type PublicOrder, type RestoOrderStatus } from '@/lib/resto-api';
import { readOrderTableToken } from './use-table-cart';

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

const isFinal = (status: RestoOrderStatus) => status === 'closed' || status === 'cancelled';

export function OrderTracking({ initialOrder }: { initialOrder: PublicOrder }) {
    const [order, setOrder] = useState(initialOrder);
    const [offline, setOffline] = useState(false);
    const [tableToken, setTableToken] = useState<string | null>(null);
    useEffect(() => setTableToken(readOrderTableToken(initialOrder.trackingToken)), [initialOrder.trackingToken]);
    const final = isFinal(order.status);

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

    const copy = COPY[order.status];
    const cancelled = order.status === 'cancelled';
    const paid = order.payment?.status === 'paid';
    const checkoutUrl = !cancelled ? order.payment?.checkoutUrl ?? null : null;
    const checkoutAmount = order.payment?.checkoutAmountMinor ?? order.totalMinor;

    return (
        <div className="mx-auto w-full max-w-lg px-5 pb-16 sm:px-8">
            <section className="pt-10 text-center" aria-live="polite">
                <span className="rm-track-icon" data-status={order.status}>
                    {cancelled ? <IconX size={30} stroke={2} aria-hidden /> : <IconCheck size={30} stroke={2} aria-hidden />}
                </span>
                <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight">{copy.title}</h1>
                <p className="mx-auto mt-2 max-w-xs text-[15px] text-fg-secondary">{copy.description}</p>
            </section>

            {!cancelled ? (
                <ol className="rm-steps mt-8" aria-label="Avance del pedido">
                    {STEPS.map((step, index) => (
                        <li key={step} data-done={index <= copy.step} aria-current={index === copy.step ? 'step' : undefined}>{step}</li>
                    ))}
                </ol>
            ) : null}
            {checkoutUrl ? (
                <section className="rm-ticket mt-8 text-center">
                    <p className="text-sm text-fg-secondary">{checkoutAmount === order.totalMinor ? 'Total a pagar' : 'Cuenta de la mesa'}</p>
                    <p className="mt-1 font-display text-4xl font-semibold tracking-tight tabular-nums">{money(checkoutAmount, order.currency)}</p>
                    <a href={checkoutUrl} className="rm-cta mt-5 w-full">Pagar con Mercado Pago</a>
                    <p className="mt-3 text-xs text-fg-muted">Pagas en Mercado Pago y vuelves a esta página.</p>
                </section>
            ) : null}
            {offline ? <p role="status" className="mt-4 text-center text-sm text-fg-muted">Sin conexión. Seguimos intentando actualizar.</p> : null}

            <section className="rm-ticket mt-8">
                <div className="flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-xl font-semibold tracking-tight tabular-nums">Pedido #{order.number}</h2>
                    <span className="flex items-center gap-2 text-sm text-fg-secondary">
                        {paid ? <span className="ro-status" data-tone="success">Pagado</span> : null}
                        {order.tableName}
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
                    <div className="flex items-baseline justify-between text-base font-semibold"><dt>Total</dt><dd className="text-lg tabular-nums">{money(order.totalMinor, order.currency)}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-fg-muted">{paid ? 'Tu pago quedó registrado.' : checkoutUrl ? 'También puedes pagar en el local.' : 'Pagas en el local.'} Este resumen no es una boleta.</p>
            </section>

            {tableToken ? (
                <Link href={`/${order.location.slug}/mesa/${tableToken}`} className="rm-cta mt-6 w-full justify-center">
                    <IconPlus size={18} stroke={2} aria-hidden /> Pedir más
                </Link>
            ) : null}
        </div>
    );
}

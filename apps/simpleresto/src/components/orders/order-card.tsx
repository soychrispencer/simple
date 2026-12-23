'use client';

import { IconAlertTriangle, IconArrowBackUp, IconBan, IconCalendarClock, IconCash, IconCheck, IconClock, IconMoped, IconNote, IconPhone, IconPrinter, IconUser } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import Link from 'next/link';
import { PanelButton } from '@simple/ui/panel';
import { RowMenu } from '@/components/ui/row-menu';
import type { RestoOrder } from '@/lib/resto-api';
import { courseLabel, DELIVERY_STATUS, needsCourier, orderPlace, SOURCE_LABEL } from './order-place';
import { clockLabel, dueSince, elapsedLabel, pickupLabel } from './use-now';

export const ORDER_STATUS_LABEL: Record<RestoOrder['status'], string> = {
    received: 'Nuevo',
    preparing: 'En preparación',
    ready: 'Listo',
    served: 'Servido',
    closed: 'Cerrado',
    cancelled: 'Anulado',
};

export const ORDER_STATUS_TONE: Record<RestoOrder['status'], string> = {
    received: 'accent',
    preparing: 'info',
    ready: 'success',
    served: 'muted',
    closed: 'muted',
    cancelled: 'danger',
};

/** Las apps cancelan solas lo que nadie toma a tiempo. */
function acceptWithin(acceptBy: string, now: number): string {
    const minutes = Math.ceil((Date.parse(acceptBy) - now) / 60_000);
    return minutes > 1 ? `Tómalo en ${minutes} minutos` : minutes === 1 ? 'Tómalo en menos de un minuto' : 'Se está venciendo el plazo';
}

export function OrderCard({
    order,
    now,
    timezone,
    busy,
    canCancel,
    onAccept,
    onFire,
    onReady,
    onRecall,
    onServe,
    onCharge,
    onClose,
    onCancel,
    onPrint,
}: {
    order: RestoOrder;
    now: number;
    timezone: string;
    busy: boolean;
    canCancel: boolean;
    onAccept?: () => void;
    /** Marchar un tiempo que esperaba. */
    onFire?: () => void;
    onReady?: () => void;
    onRecall?: () => void;
    onServe?: () => void;
    /** Solo con la caja activa y si falta cobrar. */
    onCharge?: () => void;
    onClose?: () => void;
    onCancel?: () => void;
    onPrint?: () => void;
}) {
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: order.currency as CurrencyCode });
    /** Un solo botón principal: el siguiente paso natural del pedido. */
    const next = {
        received: order.held ? { label: 'Marchar', run: onFire, primary: true } : { label: 'Tomar pedido', run: onAccept, primary: true },
        preparing: { label: 'Marcar listo', run: onReady, primary: true },
        ready: { label: 'Entregado', run: onServe, primary: true },
        served: onCharge ? { label: 'Cobrar', run: onCharge, primary: true } : { label: 'Cerrar', run: onClose, primary: false },
        closed: null,
        cancelled: null,
    }[order.status];
    /** Con despacho, lo listo se entrega desde Delivery: ahí se pide y se sigue al repartidor. */
    const dispatchable = order.delivery !== null && order.status === 'ready';
    const isFinal = order.status === 'closed' || order.status === 'cancelled';
    const minutesOpen = (now - new Date(dueSince(order)).getTime()) / 60_000;

    return (
        <article className="ro-card" data-status={order.status} data-busy={busy} data-late={!isFinal && !order.held && minutesOpen >= 20}>
            <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <div className="min-w-0 flex-1 basis-44">
                    <p className="flex items-baseline gap-2">
                        <span className="ro-number">#{order.number}</span>
                        <span className="truncate text-[15px] font-semibold">{orderPlace(order)}</span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-muted">
                        <span className="inline-flex items-center gap-1" title={clockLabel(order.placedAt, timezone)}>
                            <IconClock size={14} stroke={1.8} />
                            {isFinal ? clockLabel(order.placedAt, timezone) : elapsedLabel(order.firedAt ?? order.placedAt, now)}
                        </span>
                        {order.customerName ? (
                            <span className="inline-flex items-center gap-1"><IconUser size={14} stroke={1.8} />{order.customerName}</span>
                        ) : null}
                        {order.customerPhone && !isFinal ? <a href={`tel:${order.customerPhone}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline"><IconPhone size={14} stroke={1.8} aria-hidden />{order.customerPhone}</a> : null}
                        {order.held || order.course > 1 ? <span className="font-medium text-fg-secondary">{courseLabel(order.course)}</span> : null}
                        {order.source ? <span className="font-medium text-fg-secondary">{SOURCE_LABEL[order.source]}{order.app ? ` ${order.app.displayId}` : ''}</span> : null}
                        {order.takenBy ? <span>Tomó {order.takenBy}</span> : null}
                    </p>
                </div>
                <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                    {order.paidAt ? <span className="ro-status" data-tone="success">Pagado</span> : order.paidMinor > 0 ? <span className="ro-status" data-tone="info">Pago parcial</span> : null}
                    <span className="ro-status" data-tone={order.held ? 'muted' : ORDER_STATUS_TONE[order.status]}>{order.held ? 'En espera' : ORDER_STATUS_LABEL[order.status]}</span>
                </span>
            </header>

            {order.app?.error ? <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] font-medium"><IconAlertTriangle size={16} stroke={1.9} className="mt-px shrink-0" aria-hidden />{order.app.error}</p> : null}
            {order.app?.state === 'new' && order.status === 'received' ? <p className="mt-3 flex items-center gap-2 text-sm font-semibold"><IconClock size={17} stroke={1.8} className="shrink-0" aria-hidden />{acceptWithin(order.app.acceptBy, now)}</p> : null}
            {order.scheduledFor && !isFinal ? (
                <p className="mt-3 flex items-center gap-2 text-sm font-semibold"><IconCalendarClock size={17} stroke={1.8} className="shrink-0" aria-hidden />Retira {pickupLabel(order.scheduledFor, timezone, now)}</p>
            ) : null}
            {order.delivery && !isFinal ? (
                <p className="mt-3 flex items-center gap-2 text-[13px] text-fg-secondary"><IconMoped size={16} stroke={1.8} className="shrink-0" aria-hidden />{DELIVERY_STATUS[order.delivery.status].label}</p>
            ) : null}

            <ul className="ro-items mt-3 grid gap-2">
                {order.items.map((item) => (
                    <li key={item.id} className="flex gap-3 text-sm">
                        <span className="ro-qty">{item.quantity}</span>
                        <span className="min-w-0 flex-1">
                            <span className="font-medium">{item.name}</span>
                            {item.modifiers.length > 0 ? (
                                <span className="block text-[13px] text-fg-secondary">
                                    {item.modifiers.map((modifier) => modifier.option).join(' · ')}
                                </span>
                            ) : null}
                            {item.note ? <span className="ro-note mt-0.5 block text-[13px]">“{item.note}”</span> : null}
                        </span>
                        <span className="shrink-0 tabular-nums text-fg-secondary">{money(item.lineTotalMinor)}</span>
                    </li>
                ))}
            </ul>

            {order.note ? (
                <p className="ro-order-note mt-3 flex gap-2 text-[13px]"><IconNote size={16} stroke={1.8} className="mt-px shrink-0" />{order.note}</p>
            ) : null}
            {order.status === 'cancelled' && order.cancelReason ? (
                <p className="mt-3 text-[13px] text-fg-muted">Motivo: {order.cancelReason}</p>
            ) : null}

            <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3 border-border">
                <div>
                    <p className="text-[12px] text-fg-muted">{order.itemCount} {order.itemCount === 1 ? 'producto' : 'productos'}{order.deliveryFeeMinor > 0 ? ' + despacho' : ''}</p>
                    <p className="text-base font-semibold tabular-nums">{money(order.totalMinor)}</p>
                    {order.discountMinor > 0 ? <p className="text-[12px] text-fg-muted">−{money(order.discountMinor)} · {order.discountReason}</p> : null}
                </div>
                {!isFinal ? (
                    <div className="ml-auto flex items-center gap-1.5 whitespace-nowrap">
                        {dispatchable && order.delivery ? (
                            <Link href="/panel/delivery" className={needsCourier(order.delivery) ? 'rp-cta h-10!' : 'rp-ghost-link'}><IconMoped size={17} stroke={1.8} /> {needsCourier(order.delivery) ? 'Despachar' : 'Ver reparto'}</Link>
                        ) : next?.run ? (
                            <PanelButton variant={next.primary ? 'primary' : 'secondary'} className="h-10 px-4" onClick={next.run} disabled={busy}>
                                {next.primary && next.run !== onCharge ? <IconCheck size={17} stroke={2.2} /> : null} {next.label}
                            </PanelButton>
                        ) : null}
                        <RowMenu
                            label={`Más acciones para el pedido ${order.number}`}
                            disabled={busy}
                            items={[
                                ...(onPrint ? [{ label: 'Imprimir comanda', icon: <IconPrinter size={16} stroke={1.8} />, onSelect: onPrint }] : []),
                                ...(order.status === 'ready' && onRecall ? [{ label: 'Volver a preparación', icon: <IconArrowBackUp size={16} stroke={1.8} />, onSelect: onRecall }] : []),
                                ...(dispatchable && onServe ? [{ label: 'Marcar entregado', icon: <IconCheck size={16} stroke={1.8} />, onSelect: onServe }] : []),
                                ...(order.status !== 'served' && onCharge ? [{ label: 'Cobrar ahora', icon: <IconCash size={16} stroke={1.8} />, onSelect: onCharge }] : []),
                                ...((order.status !== 'served' || onCharge) && onClose ? [{ label: onCharge ? 'Cerrar sin cobrar' : 'Cerrar pedido', icon: <IconCheck size={16} stroke={1.8} />, onSelect: onClose }] : []),
                                ...(canCancel && onCancel && (order.paidMinor === 0 || order.app) ? [{ label: order.app?.state === 'new' ? 'Rechazar pedido' : 'Anular pedido', icon: <IconBan size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: onCancel }] : []),
                            ]}
                        />
                    </div>
                ) : null}
            </footer>
        </article>
    );
}

'use client';

import { IconBan, IconExternalLink, IconMapPin, IconMoped, IconNote, IconPhone } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton } from '@simple/ui/panel';
import { ORDER_STATUS_LABEL } from '@/components/orders/order-card';
import { addressLabel, DELIVERY_STATUS, isOnTheWay, needsCourier } from '@/components/orders/order-place';
import { clockLabel, elapsedLabel } from '@/components/orders/use-now';
import { RowMenu } from '@/components/ui/row-menu';
import type { RestoDelivery, RestoOrder } from '@/lib/resto-api';

/** Un despacho: a quién, a dónde, en qué va y el siguiente paso. */
export function DeliveryCard({ order, delivery, now, timezone, busy, onRequest, onCharge, onCancel }: {
    order: RestoOrder;
    delivery: RestoDelivery;
    now: number;
    timezone: string;
    busy: boolean;
    onRequest?: () => void;
    /** Solo si falta cobrar: el repartidor no recibe pagos. */
    onCharge?: () => void;
    onCancel?: () => void;
}) {
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: order.currency as CurrencyCode });
    const status = DELIVERY_STATUS[delivery.status];
    const waiting = needsCourier(delivery);
    const problem = status.tone === 'danger' || Boolean(delivery.lastError);
    const delivered = delivery.status === 'delivered';
    const extraCost = delivery.providerFeeMinor - delivery.feeMinor;

    return (
        <article className="rp-surface rd-card" data-tone={problem ? 'problem' : waiting ? 'attention' : undefined} data-busy={busy}>
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="flex items-baseline gap-2">
                        <span className="ro-number">#{order.number}</span>
                        <span className="truncate text-[15px] font-semibold">{delivery.recipientName}</span>
                    </p>
                    <p className="mt-0.5 text-[13px] text-fg-muted">
                        {delivered && delivery.deliveredAt ? `Entregado a las ${clockLabel(delivery.deliveredAt, timezone)}` : `${isOnTheWay(order) ? 'Pedido' : `${ORDER_STATUS_LABEL[order.status]} ·`} ${elapsedLabel(order.placedAt, now)}`}
                        {delivery.test ? ' · prueba' : ''}
                    </p>
                </div>
                <span className="ro-status" data-tone={status.tone}>{status.label}</span>
            </header>

            {!waiting && !delivered ? (
                <ol className="rd-track" aria-label={`Avance: ${status.label}`}>
                    {[1, 2, 3, 4].map((step) => <li key={step} data-done={step <= status.step} />)}
                </ol>
            ) : null}

            <div className="grid gap-1.5 text-sm">
                <p className="flex gap-2"><IconMapPin size={17} stroke={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden />{addressLabel(delivery)}</p>
                {delivery.notes ? <p className="flex gap-2 text-fg-secondary"><IconNote size={17} stroke={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden />{delivery.notes}</p> : null}
                {!delivered ? (
                    <a href={`tel:${delivery.recipientPhone}`} className="flex w-fit gap-2 font-medium hover:underline"><IconPhone size={17} stroke={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden />{delivery.recipientPhone}</a>
                ) : null}
                {delivery.courier?.name ? (
                    <p className="flex gap-2 text-fg-secondary">
                        <IconMoped size={17} stroke={1.8} className="mt-0.5 shrink-0 text-fg-muted" aria-hidden />
                        <span>{delivery.courier.name}{delivery.dropoffEta && !delivered ? ` · llega cerca de las ${clockLabel(delivery.dropoffEta, timezone)}` : ''}</span>
                    </p>
                ) : null}
            </div>

            {delivery.lastError ? <p className="text-sm font-medium text-(--color-error)">{delivery.lastError}</p> : null}

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <div>
                    <p className="text-[12px] text-fg-muted">
                        Despacho {money(delivery.feeMinor)}{extraCost > 0 ? ` · Uber cobra ${money(delivery.providerFeeMinor)}` : ''}
                    </p>
                    <p className="flex items-center gap-2 text-base font-semibold tabular-nums">
                        {money(order.totalMinor)}
                        {order.paidAt ? <span className="ro-status" data-tone="success">Pagado</span> : onCharge ? <span className="ro-status">Sin pagar</span> : null}
                    </p>
                </div>
                <div className="flex items-center gap-1.5">
                    {delivery.trackingUrl && !delivered ? (
                        <a href={delivery.trackingUrl} target="_blank" rel="noopener noreferrer" className="rp-ghost-link h-10!"><IconExternalLink size={16} stroke={1.8} /> Ver mapa</a>
                    ) : null}
                    {waiting && onCharge ? <PanelButton variant="primary" className="h-10 px-4" onClick={onCharge} disabled={busy}>Cobrar</PanelButton> : null}
                    {waiting && onRequest && !onCharge ? (
                        <PanelButton variant="primary" className="h-10 px-4" onClick={onRequest} loading={busy}>
                            {delivery.status === 'requesting' ? 'Reintentar' : delivery.status === 'waiting' ? 'Pedir repartidor' : 'Pedir otro'}
                        </PanelButton>
                    ) : null}
                    <RowMenu
                        label={`Más acciones para el despacho del pedido ${order.number}`}
                        disabled={busy}
                        items={[
                            ...(waiting && onCharge && onRequest ? [{ label: 'Pedir repartidor sin cobrar', icon: <IconMoped size={16} stroke={1.8} />, onSelect: onRequest }] : []),
                            ...(!waiting && !delivered && onCancel ? [{ label: 'Cancelar reparto', icon: <IconBan size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: onCancel }] : []),
                        ]}
                    />
                </div>
            </footer>
        </article>
    );
}

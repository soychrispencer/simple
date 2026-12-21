'use client';

import { IconBan, IconCheck, IconClock, IconNote, IconUser } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton } from '@simple/ui/panel';
import { RowMenu } from '@/components/ui/row-menu';
import type { RestoOrder } from '@/lib/resto-api';
import { clockLabel, elapsedLabel } from './use-now';

export const ORDER_STATUS_LABEL: Record<RestoOrder['status'], string> = {
    received: 'Nuevo',
    preparing: 'En preparación',
    ready: 'Listo',
    served: 'Servido',
    closed: 'Cerrado',
    cancelled: 'Anulado',
};

const STATUS_TONE: Record<RestoOrder['status'], string> = {
    received: 'accent',
    preparing: 'info',
    ready: 'success',
    served: 'success',
    closed: 'muted',
    cancelled: 'danger',
};

export function OrderCard({
    order,
    now,
    timezone,
    busy,
    canCancel,
    onAccept,
    onClose,
    onCancel,
}: {
    order: RestoOrder;
    now: number;
    timezone: string;
    busy: boolean;
    canCancel: boolean;
    onAccept?: () => void;
    onClose?: () => void;
    onCancel?: () => void;
}) {
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: order.currency as CurrencyCode });
    const isNew = order.status === 'received';
    const isFinal = order.status === 'closed' || order.status === 'cancelled';
    const minutesOpen = (now - new Date(order.placedAt).getTime()) / 60_000;

    return (
        <article className="ro-card" data-status={order.status} data-busy={busy} data-late={!isFinal && minutesOpen >= 20}>
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="flex items-baseline gap-2">
                        <span className="ro-number">#{order.number}</span>
                        <span className="truncate text-[15px] font-semibold">{order.table?.name ?? 'Sin mesa'}</span>
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-muted">
                        <span className="inline-flex items-center gap-1" title={clockLabel(order.placedAt, timezone)}>
                            <IconClock size={14} stroke={1.8} />
                            {isFinal ? clockLabel(order.placedAt, timezone) : elapsedLabel(order.placedAt, now)}
                        </span>
                        {order.customerName ? (
                            <span className="inline-flex items-center gap-1"><IconUser size={14} stroke={1.8} />{order.customerName}</span>
                        ) : null}
                    </p>
                </div>
                <span className="ro-status" data-tone={STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</span>
            </header>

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

            <footer className="mt-4 flex items-center justify-between gap-3 border-t pt-3 border-border">
                <div>
                    <p className="text-[12px] text-fg-muted">{order.itemCount} {order.itemCount === 1 ? 'producto' : 'productos'}</p>
                    <p className="text-base font-semibold tabular-nums">{money(order.totalMinor)}</p>
                </div>
                {!isFinal ? (
                    <div className="flex items-center gap-1.5">
                        {isNew && onAccept ? (
                            <PanelButton variant="primary" className="h-10 px-4" onClick={onAccept} disabled={busy}>
                                <IconCheck size={17} stroke={2.2} /> Tomar pedido
                            </PanelButton>
                        ) : onClose ? (
                            <PanelButton variant="secondary" className="h-10 px-4" onClick={onClose} disabled={busy}>
                                Cerrar
                            </PanelButton>
                        ) : null}
                        <RowMenu
                            label={`Más acciones para el pedido ${order.number}`}
                            disabled={busy}
                            items={[
                                ...(isNew && onClose ? [{ label: 'Cerrar pedido', icon: <IconCheck size={16} stroke={1.8} />, onSelect: onClose }] : []),
                                ...(canCancel && onCancel ? [{ label: 'Anular pedido', icon: <IconBan size={16} stroke={1.8} />, tone: 'danger' as const, onSelect: onCancel }] : []),
                            ]}
                        />
                    </div>
                ) : null}
            </footer>
        </article>
    );
}

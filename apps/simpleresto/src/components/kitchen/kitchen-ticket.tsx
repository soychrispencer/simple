import { IconArrowBackUp, IconCalendarClock, IconCheck, IconFlame, IconNote } from '@tabler/icons-react';
import { orderPlace, SOURCE_LABEL } from '@/components/orders/order-place';
import { dueSince, pickupLabel, shortElapsedLabel } from '@/components/orders/use-now';
import type { RestoOrder } from '@/lib/resto-api';

const WARN_MINUTES = 10;
const LATE_MINUTES = 20;

/** Tarjeta de cocina: qué preparar, para dónde y hace cuánto. Sin precios. */
export function KitchenTicket({
    order,
    now,
    timezone,
    busy,
    canOperate,
    onStart,
    onReady,
    onRecall,
    onServe,
}: {
    order: RestoOrder;
    now: number;
    timezone: string;
    busy: boolean;
    canOperate: boolean;
    onStart: () => void;
    onReady: () => void;
    onRecall: () => void;
    /** No existe en delivery: se entrega cuando llega a la casa, no al salir de la cocina. */
    onServe?: () => void;
}) {
    const isReady = order.status === 'ready';
    // En preparación cuenta lo que lleva esperando el cliente; ya listo, lo que lleva en el mesón.
    const since = isReady && order.readyAt ? order.readyAt : dueSince(order);
    /** Todavía no es la hora elegida: no corre el reloj de atraso. */
    const early = !isReady && order.scheduledFor !== null && new Date(order.scheduledFor).getTime() > now;
    const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
    const pace = minutes >= LATE_MINUTES ? 'late' : minutes >= WARN_MINUTES ? 'warn' : 'ok';

    return (
        <article className="rk-ticket" data-status={order.status} data-pace={pace} data-busy={busy} aria-label={`Pedido ${order.number}, ${orderPlace(order)}`}>
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="rk-table">{orderPlace(order)}</h3>
                    <p className="text-[15px] text-fg-secondary">
                        #{order.number}{order.source ? ` · ${SOURCE_LABEL[order.source]}` : ''}{order.customerName ? ` · ${order.customerName}` : ''}{order.paidAt ? ' · Pagado' : ''}
                    </p>
                </div>
                <span className="rk-time" data-pace={pace}>{early ? '' : shortElapsedLabel(since, now)}</span>
            </header>
            {order.scheduledFor ? <p className="mt-2 flex items-center gap-2 text-lg font-semibold"><IconCalendarClock size={20} stroke={1.8} aria-hidden />Para las {pickupLabel(order.scheduledFor, timezone, now)}</p> : null}

            <ul className="mt-4 grid gap-3">
                {order.items.map((item) => (
                    <li key={item.id} className="flex gap-3">
                        <span className="rk-qty">{item.quantity}</span>
                        <div className="min-w-0 flex-1">
                            <p className="rk-item">{item.name}</p>
                            {item.modifiers.length > 0 ? (
                                <p className="text-base text-fg-secondary">{item.modifiers.map((modifier) => modifier.option).join(' · ')}</p>
                            ) : null}
                            {item.note ? <p className="rk-note mt-1">{item.note}</p> : null}
                        </div>
                    </li>
                ))}
            </ul>
            {order.note ? (
                <p className="rk-note mt-4 flex gap-2"><IconNote size={20} stroke={1.8} className="mt-0.5 shrink-0" aria-hidden />{order.note}</p>
            ) : null}

            {canOperate ? (
                <div className="mt-5 flex gap-2">
                    {order.status === 'received' ? (
                        <button type="button" className="rk-action" data-tone="start" onClick={onStart} disabled={busy}>
                            <IconFlame size={22} stroke={1.8} aria-hidden /> Empezar
                        </button>
                    ) : order.status === 'preparing' ? (
                        <button type="button" className="rk-action" data-tone="ready" onClick={onReady} disabled={busy}>
                            <IconCheck size={22} stroke={2.2} aria-hidden /> Listo
                        </button>
                    ) : (
                        <>
                            <button type="button" className="rk-action rk-action-icon" onClick={onRecall} disabled={busy} aria-label={`Devolver el pedido ${order.number} a preparación`} title="Volver a preparación">
                                <IconArrowBackUp size={22} stroke={1.8} aria-hidden />
                            </button>
                            {onServe
                                ? <button type="button" className="rk-action" onClick={onServe} disabled={busy}>Entregado</button>
                                : <p className="flex flex-1 items-center justify-center text-base font-medium text-fg-secondary">Espera al repartidor</p>}
                        </>
                    )}
                </div>
            ) : null}
        </article>
    );
}

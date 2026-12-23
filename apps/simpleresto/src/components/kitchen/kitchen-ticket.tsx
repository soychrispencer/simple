import { IconArrowBackUp, IconCalendarClock, IconCheck, IconFlame, IconNote, IconPrinter } from '@tabler/icons-react';
import { courseLabel, orderPlace, SOURCE_LABEL } from '@/components/orders/order-place';
import { dueSince, pickupLabel, shortElapsedLabel } from '@/components/orders/use-now';
import type { KitchenCard, KitchenItem } from '@/lib/kitchen';

const WARN_MINUTES = 10;
const LATE_MINUTES = 20;

/** Tarjeta de cocina: qué preparar, para dónde y hace cuánto. Sin precios. Tocar un producto lo marca listo. */
export function KitchenTicket({
    card: { order, stage, items },
    now,
    timezone,
    busy,
    canOperate,
    onStart,
    onReady,
    onRecall,
    onServe,
    onItem,
    onPrint,
}: {
    card: KitchenCard;
    now: number;
    timezone: string;
    busy: boolean;
    canOperate: boolean;
    onStart: () => void;
    onReady: () => void;
    onRecall: () => void;
    /** No existe en delivery: se entrega cuando llega a la casa, no al salir de la cocina. */
    onServe?: () => void;
    onItem: (item: KitchenItem) => void;
    onPrint: () => void;
}) {
    const isReady = stage === 'ready';
    /** A esta estación no le queda nada, pero otra sigue trabajando. */
    const waiting = isReady && order.status !== 'ready';
    // En preparación cuenta lo que lleva esperando el cliente; ya listo, lo que lleva en el mesón.
    const since = isReady && order.readyAt ? order.readyAt : dueSince(order);
    /** Todavía no es la hora elegida: no corre el reloj de atraso. */
    const early = !isReady && order.scheduledFor !== null && new Date(order.scheduledFor).getTime() > now;
    const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
    const pace = minutes >= LATE_MINUTES ? 'late' : minutes >= WARN_MINUTES ? 'warn' : 'ok';

    return (
        <article className="rk-ticket" data-status={stage} data-pace={pace} data-busy={busy} aria-label={`Pedido ${order.number}, ${orderPlace(order)}`}>
            <header className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="rk-table">{orderPlace(order)}</h3>
                    <p className="text-[15px] text-fg-secondary">
                        #{order.number}{order.course > 1 ? ` · ${courseLabel(order.course)}` : ''}{order.source ? ` · ${SOURCE_LABEL[order.source]}` : ''}{order.customerName ? ` · ${order.customerName}` : ''}{order.paidAt ? ' · Pagado' : ''}
                    </p>
                </div>
                <span className="rk-time" data-pace={pace}>{early ? '' : shortElapsedLabel(since, now)}</span>
            </header>
            {order.scheduledFor ? <p className="mt-2 flex items-center gap-2 text-lg font-semibold"><IconCalendarClock size={20} stroke={1.8} aria-hidden />Para las {pickupLabel(order.scheduledFor, timezone, now)}</p> : null}

            <ul className="mt-4 grid gap-3">
                {items.map((item) => (
                    <li key={item.id}>
                        <button type="button" className="rk-line" data-state={item.state} aria-pressed={item.state === 'done'} disabled={!canOperate || busy} onClick={() => onItem(item)}>
                        <span className="rk-qty">{item.state === 'done' ? <IconCheck size={22} stroke={2.6} aria-hidden /> : item.quantity}</span>
                        <span className="min-w-0 flex-1">
                            <span className="rk-item">{item.state === 'done' ? `${item.quantity} × ` : ''}{item.name}</span>
                            {item.modifiers.length > 0 ? (
                                <span className="block text-base text-fg-secondary">{item.modifiers.map((modifier) => modifier.option).join(' · ')}</span>
                            ) : null}
                            {item.note ? <span className="rk-note mt-1 block">{item.note}</span> : null}
                        </span>
                        </button>
                    </li>
                ))}
            </ul>
            {order.note ? (
                <p className="rk-note mt-4 flex gap-2"><IconNote size={20} stroke={1.8} className="mt-0.5 shrink-0" aria-hidden />{order.note}</p>
            ) : null}

            {canOperate ? (
                <div className="mt-5 flex gap-2">
                    {stage === 'received' ? (
                        <button type="button" className="rk-action" data-tone="start" onClick={onStart} disabled={busy}>
                            <IconFlame size={22} stroke={1.8} aria-hidden /> Empezar
                        </button>
                    ) : stage === 'preparing' ? (
                        <button type="button" className="rk-action" data-tone="ready" onClick={onReady} disabled={busy}>
                            <IconCheck size={22} stroke={2.2} aria-hidden /> Listo
                        </button>
                    ) : (
                        <>
                            <button type="button" className="rk-action rk-action-icon" onClick={onRecall} disabled={busy} aria-label={`Devolver el pedido ${order.number} a preparación`} title="Volver a preparación">
                                <IconArrowBackUp size={22} stroke={1.8} aria-hidden />
                            </button>
                            {waiting ? <p className="flex flex-1 items-center justify-center text-base font-medium text-fg-secondary">Falta otra estación</p> : onServe
                                ? <button type="button" className="rk-action" onClick={onServe} disabled={busy}>Entregado</button>
                                : <p className="flex flex-1 items-center justify-center text-base font-medium text-fg-secondary">Espera al repartidor</p>}
                        </>
                    )}
                    {!isReady ? <button type="button" className="rk-action rk-action-icon" onClick={onPrint} aria-label={`Imprimir la comanda del pedido ${order.number}`} title="Imprimir comanda"><IconPrinter size={22} stroke={1.8} aria-hidden /></button> : null}
                </div>
            ) : null}
        </article>
    );
}

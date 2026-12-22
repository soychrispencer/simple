'use client';

import { IconCheck, IconPrinter } from '@tabler/icons-react';
import { PanelButton } from '@simple/ui/panel';
import { orderPlace } from '@/components/orders/order-place';
import { printKitchenTicket } from '@/lib/print-ticket';
import type { RestoLocation, RestoOrder } from '@/lib/resto-api';

/** Lo que sigue después de enviar: cobrar, imprimir, entregar o empezar otra venta. */
export function SaleDone({ order, location, busy, canCharge, money, onCharge, onServe, onNew }: {
    order: RestoOrder;
    location: RestoLocation;
    busy: boolean;
    canCharge: boolean;
    money: (amountMinor: number) => string;
    onCharge: () => void;
    onServe: () => void;
    onNew: () => void;
}) {
    const owes = order.dueMinor > 0 && order.status !== 'cancelled';
    const handing = order.channel !== 'table' && (order.status === 'preparing' || order.status === 'ready');
    return (
        <div className="grid justify-items-center gap-1 text-center" role="status">
            <span className="rt-done" aria-hidden><IconCheck size={32} stroke={2.4} /></span>
            <p className="mt-3 font-display text-3xl font-semibold tracking-tight tabular-nums">Pedido #{order.number}</p>
            <p className="text-sm text-fg-secondary">{orderPlace(order)}{order.customerName ? ` · ${order.customerName}` : ''}</p>
            <span className="ro-status mt-2" data-tone={owes ? 'accent' : 'success'}>{owes ? `Falta cobrar ${money(order.dueMinor)}` : 'Pagado'}</span>
            <div className="mt-6 grid w-full gap-2">
                {owes && canCharge && order.channel !== 'table' ? <PanelButton variant="primary" className="h-12 w-full" disabled={busy} onClick={onCharge}>Cobrar {money(order.dueMinor)}</PanelButton> : null}
                <PanelButton variant={owes && canCharge && order.channel !== 'table' ? 'secondary' : 'primary'} className="h-12 w-full" disabled={busy} onClick={onNew}>Nueva venta</PanelButton>
                <div className="grid grid-cols-2 gap-2">
                    <PanelButton variant="secondary" className={`h-11 ${handing ? '' : 'col-span-2'}`} onClick={() => void printKitchenTicket(location, order)}><IconPrinter size={16} stroke={1.8} /> Comanda</PanelButton>
                    {handing ? <PanelButton variant="secondary" className="h-11" disabled={busy} onClick={onServe}>Entregado</PanelButton> : null}
                </div>
            </div>
        </div>
    );
}

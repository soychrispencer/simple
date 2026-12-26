'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@simple/auth';
import { PanelNotificationBell, type PanelNotificationItem } from '@simple/ui/panel';
import { orderPlace } from '@/components/orders/order-place';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { ACTIVE_LOCATION_KEY } from '@/components/resto-context';
import { restoApi, restoOrderingApi, type RestoOrder, type RestoTable, type RestoTableCall } from '@/lib/resto-api';

type Waiting = { orders: RestoOrder[]; calls: RestoTableCall[]; tables: RestoTable[] };

function toItems({ orders, calls, tables }: Waiting): PanelNotificationItem[] {
    return [
        ...calls.map((call) => ({
            id: call.id,
            kind: call.kind === 'bill' ? 'payment' as const : 'people' as const,
            title: `${tables.find((table) => table.id === call.tableId)?.name ?? 'Una mesa'} ${call.kind === 'bill' ? 'pide la cuenta' : 'llama al garzón'}`,
            createdAt: Date.parse(call.createdAt),
            href: '/panel/mesas',
            unread: true,
        })),
        ...orders.filter((order) => order.status === 'received' && !order.held).map((order) => ({
            id: order.id,
            kind: 'order' as const,
            title: `Pedido nuevo #${order.number}, ${orderPlace(order)}`,
            createdAt: Date.parse(order.placedAt),
            href: '/panel/pedidos',
            unread: true,
        })),
    ].sort((a, b) => b.createdAt - a.createdAt);
}

/** Fuera del panel no hay pedidos en vivo: se leen una vez. */
async function readWaiting(): Promise<Waiting | null> {
    const context = await restoApi.context();
    if (!context.ok) return null;
    const { locations } = context.data;
    const saved = window.localStorage.getItem(ACTIVE_LOCATION_KEY);
    const location = locations.find((item) => item.id === saved) ?? locations[0];
    if (!location?.flags.ordering) return null;
    const [orders, calls, tables] = await Promise.all([restoOrderingApi.orders(location.id), restoOrderingApi.calls(location.id), restoOrderingApi.tables(location.id)]);
    return { orders: orders.ok ? orders.data : [], calls: calls.ok ? calls.data : [], tables: tables.ok ? tables.data : [] };
}

/** Pedidos nuevos y mesas que llaman. En el panel se actualiza sola. */
export function RestoBell() {
    const live = useOptionalLiveOrders();
    const { isLoggedIn } = useAuth();
    const [waiting, setWaiting] = useState<Waiting | null>(null);
    const reads = !live && isLoggedIn;

    useEffect(() => {
        if (!reads) return;
        let active = true;
        void readWaiting().then((next) => { if (active) setWaiting(next); }, () => undefined);
        return () => { active = false; };
    }, [reads]);

    const source = live ?? waiting;
    return <PanelNotificationBell items={source ? toItems(source) : []} />;
}

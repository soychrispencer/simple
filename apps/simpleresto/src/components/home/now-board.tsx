'use client';

import { useEffect, useState } from 'react';
import { IconBell, IconCash, IconCheck, IconPackage, IconReceipt2, IconToolsKitchen2 } from '@tabler/icons-react';
import type { SimpleTask } from '@simple/ui/layout';
import type { PanelFigure } from '@simple/ui/panel';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { dueSince, elapsedLabel, useNow } from '@/components/orders/use-now';
import { courseLabel, isNextCourse, orderPlace } from '@/components/orders/order-place';
import { inventoryApi } from '@/lib/inventory-api';
import { restoTillApi, type RestoLocation, type RestoShift } from '@/lib/resto-api';

/** Un pendiente del local; `action` es lo que dice su botón cuando es el primero. */
export type RestoTodo = SimpleTask & { action: string };

/** Lo que pasa en este momento y lo que espera a alguien. Todo sale de datos en vivo; `null` mientras carga. */
export function useNowBoard({ location, canCharge, worksStock }: { location: RestoLocation; canCharge: boolean; worksStock: boolean }): { todos: RestoTodo[]; figures: PanelFigure[] } | null {
    const live = useOptionalLiveOrders();
    const revision = live?.revision ?? 0;
    const now = useNow();
    const till = Boolean(location.flags.settlement && canCharge);
    const stock = Boolean(worksStock && location.flags.inventory && location.settings.capabilities.hasInventory);
    /** undefined mientras carga; null = caja cerrada. */
    const [shift, setShift] = useState<RestoShift | null | undefined>(undefined);
    const [short, setShort] = useState<string[]>([]);

    useEffect(() => {
        if (!till) return;
        let cancelled = false;
        void restoTillApi.till(location.id).then((result) => { if (!cancelled && result.ok) setShift(result.data.shift); });
        return () => { cancelled = true; };
    }, [location.id, revision, till]);
    useEffect(() => {
        if (!stock) return;
        let cancelled = false;
        void inventoryApi.get(location.id).then((result) => { if (!cancelled && result.ok) setShort(result.data.ingredients.filter((item) => item.level !== 'ok').map((item) => item.name)); });
        return () => { cancelled = true; };
    }, [location.id, revision, stock]);

    if (!live || live.status !== 'ready') return null;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const inKitchen = live.orders.filter((order) => order.status === 'preparing').length;
    const busy = live.tables.filter((table) => table.state !== 'free').length;
    const due = live.orders.reduce((sum, order) => sum + (order.status !== 'cancelled' && order.status !== 'closed' ? order.dueMinor : 0), 0);

    const todos: RestoTodo[] = [
        ...live.calls.map((call) => ({ icon: IconBell, action: 'Ir a las mesas', title: `${live.tables.find((table) => table.id === call.tableId)?.name ?? 'Una mesa'} ${call.kind === 'bill' ? 'pide la cuenta' : 'llama al garzón'}`, detail: elapsedLabel(call.createdAt, now), href: '/panel/mesas' })),
        ...live.orders.filter((order) => order.status === 'ready').map((order) => ({ icon: IconCheck, action: 'Ir a pedidos', title: `Pedido #${order.number} listo para entregar`, detail: `${orderPlace(order)}, ${elapsedLabel(order.readyAt ?? order.placedAt, now)}`, href: '/panel/pedidos' })),
        ...live.orders.filter((order) => order.status === 'received' && !order.held && (!order.scheduledFor || Date.parse(order.scheduledFor) - now < 30 * 60_000)).map((order) => ({ icon: IconReceipt2, action: 'Ir a pedidos', title: `Pedido #${order.number} sin tomar`, detail: `${orderPlace(order)}, ${order.scheduledFor ? 'para retirar pronto' : elapsedLabel(dueSince(order), now)}`, href: '/panel/pedidos' })),
        ...live.orders.filter((order) => isNextCourse(order, live.orders)).map((order) => ({ icon: IconToolsKitchen2, action: 'Ir a las mesas', title: `${orderPlace(order)}: marchar el ${courseLabel(order.course)}`, detail: `Ya recibieron lo anterior, ${order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}`, href: '/panel/mesas' })),
        ...(till && shift === null ? [{ icon: IconCash, action: 'Abrir la caja', title: 'La caja está cerrada', detail: 'Ábrela para empezar a cobrar.', href: '/panel/caja' }] : []),
        ...(short.length ? [{ icon: IconPackage, action: 'Ver inventario', title: short.length === 1 ? `Queda poco: ${short[0]}` : `${short.length} ingredientes por reponer`, detail: short.length === 1 ? 'Revisa qué comprar.' : `${short.slice(0, 3).join(', ')}${short.length > 3 ? ' y más' : ''}`, href: '/panel/inventario' }] : []),
    ];
    const figures: PanelFigure[] = [
        ...(till ? [{ href: '/panel/caja', label: 'Por cobrar', value: money(due) }] : []),
        { href: '/panel/pedidos', label: 'Por tomar', value: live.newOrders },
        { href: location.settings.capabilities.hasKitchen && location.flags.kitchen ? '/panel/cocina' : '/panel/pedidos', label: 'En preparación', value: inKitchen },
        ...(live.tables.length > 0 ? [{ href: '/panel/mesas', label: 'Mesas ocupadas', value: `${busy} de ${live.tables.length}` }] : []),
    ];

    return { todos, figures };
}

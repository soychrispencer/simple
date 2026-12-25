'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowRight } from '@tabler/icons-react';
import { SimpleStatLink } from '@simple/ui/layout';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { dueSince, elapsedLabel, useNow } from '@/components/orders/use-now';
import { courseLabel, isNextCourse, orderPlace } from '@/components/orders/order-place';
import { inventoryApi } from '@/lib/inventory-api';
import { restoTillApi, type RestoLocation, type RestoShift } from '@/lib/resto-api';

type Todo = { id: string; title: string; detail: string; href: string };

/** Lo que pasa en este momento y lo que espera a alguien. Todo sale de datos en vivo. */
export function NowBoard({ location, canCharge, worksStock }: { location: RestoLocation; canCharge: boolean; worksStock: boolean }) {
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

    const todos: Todo[] = [
        ...live.calls.map((call) => ({ id: call.id, title: `${live.tables.find((table) => table.id === call.tableId)?.name ?? 'Una mesa'} ${call.kind === 'bill' ? 'pide la cuenta' : 'llama al garzón'}`, detail: elapsedLabel(call.createdAt, now), href: '/panel/mesas' })),
        ...live.orders.filter((order) => order.status === 'ready').map((order) => ({ id: order.id, title: `Pedido #${order.number} listo para entregar`, detail: `${orderPlace(order)}, ${elapsedLabel(order.readyAt ?? order.placedAt, now)}`, href: '/panel/pedidos' })),
        ...live.orders.filter((order) => order.status === 'received' && !order.held && (!order.scheduledFor || Date.parse(order.scheduledFor) - now < 30 * 60_000)).map((order) => ({ id: order.id, title: `Pedido #${order.number} sin tomar`, detail: `${orderPlace(order)}, ${order.scheduledFor ? 'para retirar pronto' : elapsedLabel(dueSince(order), now)}`, href: '/panel/pedidos' })),
        ...live.orders.filter((order) => isNextCourse(order, live.orders)).map((order) => ({ id: order.id, title: `${orderPlace(order)}: marchar el ${courseLabel(order.course)}`, detail: `Ya recibieron lo anterior, ${order.items.map((item) => `${item.quantity}× ${item.name}`).join(', ')}`, href: '/panel/mesas' })),
        ...(till && shift === null ? [{ id: 'till', title: 'La caja está cerrada', detail: 'Ábrela para empezar a cobrar.', href: '/panel/caja' }] : []),
        ...(short.length ? [{ id: 'stock', title: short.length === 1 ? `Queda poco: ${short[0]}` : `${short.length} ingredientes por reponer`, detail: short.length === 1 ? 'Revisa qué comprar.' : `${short.slice(0, 3).join(', ')}${short.length > 3 ? ' y más' : ''}`, href: '/panel/inventario' }] : []),
    ];
    const shown = todos.slice(0, 6);

    return (
        <>
            <div className="rn-now mt-6">
                <SimpleStatLink href="/panel/pedidos" value={live.newOrders} label="Por tomar" signal={live.newOrders > 0} LinkComponent={Link} />
                <SimpleStatLink href={location.settings.capabilities.hasKitchen && location.flags.kitchen ? '/panel/cocina' : '/panel/pedidos'} value={inKitchen} label="En preparación" LinkComponent={Link} />
                {live.tables.length > 0 ? <SimpleStatLink href="/panel/mesas" value={`${busy} de ${live.tables.length}`} label="Mesas ocupadas" LinkComponent={Link} /> : null}
                {till ? <SimpleStatLink href="/panel/caja" value={money(due)} label="Por cobrar" LinkComponent={Link} /> : null}
            </div>
            <section className="rp-surface mt-4 overflow-hidden" aria-labelledby="por-atender">
                <h2 id="por-atender" className="border-b border-border px-[18px] py-3.5 text-sm font-semibold">Por atender</h2>
                {shown.length === 0 ? <p className="px-[18px] py-6 text-sm text-fg-secondary">Todo al día. Aquí aparece lo que necesite a alguien.</p> : shown.map((todo) => (
                    <Link key={todo.id} href={todo.href} className="rn-todo">
                        <span className="rn-dot" aria-hidden />
                        <span className="min-w-0 flex-1"><span className="block truncate text-base font-medium">{todo.title}</span><span className="block truncate text-sm text-fg-muted">{todo.detail}</span></span>
                        <IconArrowRight size={16} stroke={1.8} className="shrink-0 text-fg-muted" aria-hidden />
                    </Link>
                ))}
                {todos.length > shown.length ? <Link href="/panel/pedidos" className="rn-todo text-sm font-medium">Ver {todos.length - shown.length} más</Link> : null}
            </section>
        </>
    );
}

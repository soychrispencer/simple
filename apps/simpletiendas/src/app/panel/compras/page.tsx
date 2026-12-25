'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconChevronRight } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelEmptyState, PanelNotice, PanelPageHeader, PanelSectionTabs } from '@simple/ui/panel';
import { purchaseTabs } from '@/components/panel/panel-section-tabs';
import { formatClp, formatDay, orderStatusMeta } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function BuyerOrdersPage() {
    const [orders, setOrders] = useState<TiendaOrderView[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        void tiendasFetch<{ orders: TiendaOrderView[] }>('/api/tiendas/my-orders').then((res) => {
            if (res.data) setOrders(res.data.orders);
            else setFailed(true);
        });
    }, []);

    return (
        <div className="grid gap-4">
            <PanelPageHeader title="Tus compras" />
            <PanelSectionTabs items={purchaseTabs} activeKey="compras" ariaLabel="Secciones de tus compras" />
            {failed ? <PanelNotice tone="error">No pudimos cargar tus compras.</PanelNotice> : !orders ? <SimpleLoading /> : orders.length === 0 ? (
                <PanelEmptyState title="Aún no compras nada" description="Aquí verás en qué va cada pedido." action={<Link href="/explorar" className="simple-chip simple-chip--ink">Ver productos</Link>} />
            ) : (
                <ul className="simple-card px-5 py-2">
                    {orders.map((order) => (
                        <li key={order.id}>
                            <Link href={`/panel/compras/${order.id}`} className="simple-row">
                                <span className="min-w-0 flex-1">
                                    <span className="simple-row__title">{order.storeName}</span>
                                    <span className="simple-row__detail">{orderStatusMeta(order.status).label}, {formatDay(order.createdAt)}</span>
                                </span>
                                <span className="font-semibold">{formatClp(order.totalClp)}</span>
                                <IconChevronRight size={18} className="shrink-0 text-(--fg-muted)" aria-hidden />
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconArrowRight, IconShieldCheck, IconShoppingBag } from '@tabler/icons-react';
import type { TiendaOrderView } from '@simple/types';
import { PanelPageHeader } from '@simple/ui/panel';
import { formatClp, orderStatusMeta } from '@/lib/format';
import { tiendasFetch } from '@/lib/tiendas-api';

export default function BuyerOrdersPage() {
    const [orders, setOrders] = useState<TiendaOrderView[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void tiendasFetch<{ orders: TiendaOrderView[] }>('/api/tiendas/my-orders').then((res) => {
            if (res.ok && res.data) setOrders(res.data.orders);
            setLoading(false);
        });
    }, []);

    return (
        <div className="space-y-5">
            <PanelPageHeader
                title="Mis compras"
                description="Revisa el estado de tus pedidos, códigos de seguimiento y deja tu calificación verificada."
            />

            {loading ? (
                <div className="rounded-2xl border border-(--border) bg-(--surface) p-8 text-sm text-(--fg-muted)">Cargando tus compras…</div>
            ) : orders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-(--border) bg-(--surface) p-12 text-center">
                    <IconShoppingBag size={34} className="mx-auto mb-2 text-(--fg-muted)" />
                    <p className="mb-4 text-sm font-semibold">Aún no has realizado compras</p>
                    <Link href="/explorar" className="inline-flex h-10 items-center rounded-xl bg-(--button-primary-bg) px-5 text-xs font-semibold text-(--accent-contrast)">
                        Explorar catálogo
                    </Link>
                </div>
            ) : (
                <div className="space-y-3.5">
                    {orders.map((order) => {
                        const meta = orderStatusMeta(order.status);
                        return (
                            <Link
                                key={order.id}
                                href={`/panel/compras/${order.id}`}
                                className="block rounded-2xl border border-(--border) bg-(--surface) p-5 transition-colors hover:border-(--accent)"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-bold">{order.orderNumber}</span>
                                        <span className="text-xs text-(--fg-muted)">· {order.storeName}</span>
                                        {order.storeIsVerified ? <IconShieldCheck size={15} className="text-(--accent-ink)" /> : null}
                                    </div>
                                    <span className="rounded-full bg-(--accent-subtle) px-3 py-1 text-xs font-semibold text-(--accent-ink)">
                                        {meta.label}
                                    </span>
                                </div>
                                <div className="mt-2 flex items-center justify-between text-xs text-(--fg-muted)">
                                    <span>{order.items.length} producto(s) · {new Date(order.createdAt).toLocaleDateString('es-CL')}</span>
                                    <span className="inline-flex items-center gap-1 text-sm font-bold text-(--fg)">
                                        {formatClp(order.totalClp)} <IconArrowRight size={15} className="text-(--accent-ink)" />
                                    </span>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

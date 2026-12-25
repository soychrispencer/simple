'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TiendaPaymentMethod } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelCard, PanelEmptyState, PanelNotice, PanelPageHeader } from '@simple/ui/panel';
import { formatClp, paymentMethodLabel } from '@/lib/format';
import { tiendasFetch, type SellerOverviewResponse } from '@/lib/tiendas-api';

export default function SellerStatsPage() {
    const [data, setData] = useState<SellerOverviewResponse | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        void tiendasFetch<SellerOverviewResponse>('/api/tiendas/panel/overview').then((res) => {
            if (res.data) setData(res.data);
            else setFailed(true);
        });
    }, []);

    if (failed) return <PanelNotice tone="error">No pudimos cargar tus estadísticas.</PanelNotice>;
    if (!data) return <SimpleLoading />;

    const { metrics, topProducts = [], paymentBreakdown = [] } = data;
    if (metrics.totalViews === 0 && metrics.paidOrdersCount === 0) {
        const published = metrics.activeProducts > 0;
        return (
            <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-4">
                <PanelPageHeader title="Estadísticas" />
                <PanelCard>
                    <PanelEmptyState
                        title={published ? 'Aún no hay visitas' : 'Aún no hay nada que medir'}
                        description={published ? 'Comparte tu tienda y aquí verás cuántos la visitan y cuántos compran.' : 'Publica tu primer producto y aquí verás visitas y ventas.'}
                        action={published
                            ? <Link href="/panel/difusion" className="simple-chip simple-chip--ink">Compartir mi tienda</Link>
                            : <Link href="/panel/publicar" className="simple-chip simple-chip--ink">Publicar un producto</Link>}
                    />
                </PanelCard>
            </div>
        );
    }

    const conversion = metrics.totalViews > 0 ? (metrics.paidOrdersCount / metrics.totalViews) * 100 : 0;
    const stats = [
        { value: formatClp(metrics.averageTicketClp ?? 0), label: 'Compra promedio' },
        { value: metrics.totalUnitsSold.toLocaleString('es-CL'), label: 'Unidades vendidas' },
        { value: metrics.totalViews.toLocaleString('es-CL'), label: 'Visitas' },
        { value: `${conversion.toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`, label: 'De las visitas compra' },
    ];

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelPageHeader title="Estadísticas" />

            <section className="simple-card simple-card--signal p-6">
                <h2 className="font-semibold">Has vendido</h2>
                <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[3.5rem]">{formatClp(metrics.revenueClp)}</p>
                <p className="mt-3 text-sm">{metrics.paidOrdersCount === 1 ? '1 pedido pagado' : `${metrics.paidOrdersCount} pedidos pagados`}, {metrics.deliveredOrdersCount ?? 0} {metrics.deliveredOrdersCount === 1 ? 'entregado' : 'entregados'}</p>
            </section>

            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {stats.map((stat) => (
                    <div key={stat.label} className="simple-stat flex-col-reverse justify-end">
                        <dt className="simple-stat__label">{stat.label}</dt>
                        <dd className="simple-stat__value">{stat.value}</dd>
                    </div>
                ))}
            </dl>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[2fr_1fr] lg:items-start">
                <section className="simple-card px-5 pt-5 pb-2">
                    <h2 className="mb-1 text-xl font-semibold tracking-tight">Tus productos</h2>
                    {topProducts.length === 0 ? <p className="pb-4 text-(--fg-muted)">Publica uno para ver sus visitas y ventas.</p> : (
                        <ul>
                            {topProducts.map((product) => (
                                <li key={product.id}>
                                    <Link href={`/producto/${product.slug}`} className="simple-row">
                                        <span className="min-w-0 flex-1">
                                            <span className="simple-row__title">{product.title}</span>
                                            <span className="simple-row__detail">{product.viewsCount} visitas, {product.stock === 0 ? 'sin stock' : `quedan ${product.stock}`}</span>
                                        </span>
                                        <span className="shrink-0 font-semibold">{product.salesCount === 1 ? '1 venta' : `${product.salesCount} ventas`}</span>
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <section className="simple-card px-5 pt-5 pb-2">
                    <h2 className="mb-1 text-xl font-semibold tracking-tight">Cómo te pagan</h2>
                    {paymentBreakdown.length === 0 ? <p className="pb-4 text-(--fg-muted)">Aún no hay pedidos pagados.</p> : (
                        <ul>
                            {paymentBreakdown.map((row) => (
                                <li key={row.paymentMethod} className="simple-row">
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title">{paymentMethodLabel(row.paymentMethod as TiendaPaymentMethod)}</span>
                                        <span className="simple-row__detail">{row.ordersCount === 1 ? '1 pedido' : `${row.ordersCount} pedidos`}</span>
                                    </span>
                                    <span className="font-semibold">{formatClp(row.revenueClp)}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
}

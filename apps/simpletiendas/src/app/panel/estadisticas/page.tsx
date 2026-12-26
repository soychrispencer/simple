'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SimpleListCard } from '@simple/ui/layout';
import { PanelCard, PanelEmptyState, PanelNotice, PanelNumbers, PanelPageHeader, PanelPageLoading } from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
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
    if (!data) return <PanelPageLoading />;

    const { metrics, topProducts = [] } = data;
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

            <PanelNumbers
                signal={{ title: 'Has vendido', value: formatClp(metrics.revenueClp), detail: `${metrics.paidOrdersCount === 1 ? '1 pedido pagado' : `${metrics.paidOrdersCount} pedidos pagados`}, ${metrics.deliveredOrdersCount ?? 0} ${metrics.deliveredOrdersCount === 1 ? 'entregado' : 'entregados'}` }}
                rows={stats}
            />

            <SimpleListCard title="Tus productos">
                {topProducts.length === 0 ? <li className="pb-4 text-(--fg-muted)">Publica uno para ver sus visitas y ventas.</li> : topProducts.map((product) => (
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
            </SimpleListCard>

        </div>
    );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconExternalLink, IconSparkles } from '@tabler/icons-react';
import { PanelCard, PanelNotice, PanelPageHeader, PanelStatCard, SkeletonCard } from '@simple/ui/panel';
import { formatClp, paymentMethodLabel } from '@/lib/format';
import type { TiendaPaymentMethod } from '@simple/types';
import { tiendasFetch, type SellerOverviewResponse } from '@/lib/tiendas-api';

export default function SellerAnalyticsPage() {
    const [data, setData] = useState<SellerOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void tiendasFetch<SellerOverviewResponse>('/api/tiendas/panel/overview').then((res) => {
            if (res.ok && res.data) setData(res.data);
            setLoading(false);
        });
    }, []);

    if (loading) {
        return (
            <div className="space-y-4">
                <PanelPageHeader title="Estadísticas y rendimiento" description="Seguimiento real de tus ventas directas, ahorro frente a comisiones tradicionales y conversión por producto." />
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                </div>
            </div>
        );
    }

    if (!data) {
        return (
            <div className="space-y-4">
                <PanelPageHeader title="Estadísticas y rendimiento" />
                <PanelNotice tone="error">No pudimos cargar las estadísticas.</PanelNotice>
            </div>
        );
    }

    const { metrics, topProducts = [], paymentBreakdown = [] } = data;
    const conversionPct =
        metrics.totalViews > 0
            ? ((metrics.paidOrdersCount / metrics.totalViews) * 100).toFixed(1)
            : '0.0';

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Estadísticas y rendimiento"
                description="Seguimiento real de tus ventas directas, ahorro frente a comisiones tradicionales y conversión por producto."
            />

            {/* KPIs Principales */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <PanelStatCard
                    label="Ingresos directos (100%)"
                    value={formatClp(metrics.revenueClp)}
                    meta={`${metrics.paidOrdersCount} pedidos pagados · ${metrics.deliveredOrdersCount ?? 0} entregados`}
                />
                <PanelStatCard
                    label="Ahorrado en comisiones"
                    value={formatClp(metrics.platformCommissionSavedClp)}
                    meta="Comparado con 16% de recargo externo"
                    icon={<IconSparkles size={16} />}
                    accent
                />
                <PanelStatCard
                    label="Ticket promedio"
                    value={formatClp(metrics.averageTicketClp ?? 0)}
                    meta={`${metrics.totalUnitsSold} unidades vendidas`}
                />
                <PanelStatCard
                    label="Visitas a productos"
                    value={String(metrics.totalViews)}
                    meta={`Tasa conversión aprox.: ${conversionPct}%`}
                />
            </div>

            {/* Desglose por Medio de Pago */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <PanelCard size="md" className="lg:col-span-5">
                    <h2 className="mb-3 text-sm font-bold">Ventas por canal de cobro directo</h2>
                    {paymentBreakdown.length === 0 ? (
                        <p className="text-xs text-(--fg-muted)">Aún no registras pedidos pagados.</p>
                    ) : (
                        <div className="space-y-3 text-xs">
                            {paymentBreakdown.map((row) => (
                                <div key={row.paymentMethod} className="flex items-center justify-between rounded-xl bg-(--bg-subtle) px-3.5 py-2.5">
                                    <div>
                                        <p className="font-bold text-(--fg)">
                                            {paymentMethodLabel(row.paymentMethod as TiendaPaymentMethod)}
                                        </p>
                                        <p className="text-2xs text-(--fg-muted)">{row.ordersCount} pedido(s)</p>
                                    </div>
                                    <span className="text-sm font-bold text-(--fg)">{formatClp(row.revenueClp)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </PanelCard>

                {/* Top Productos */}
                <section className="rounded-2xl border border-(--border) bg-(--surface) p-5 lg:col-span-7">
                    <h2 className="mb-3 text-sm font-bold">Rendimiento por producto</h2>
                    {topProducts.length === 0 ? (
                        <p className="text-xs text-(--fg-muted)">Publica productos para ver sus visitas y ventas aquí.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-(--border) text-2xs text-(--fg-muted) uppercase">
                                    <tr>
                                        <th className="pb-2">Producto</th>
                                        <th className="pb-2 text-right">Visitas</th>
                                        <th className="pb-2 text-right">Unid. vendidas</th>
                                        <th className="pb-2 text-right">Stock</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-(--border)">
                                    {topProducts.map((prod) => (
                                        <tr key={prod.id}>
                                            <td className="py-2.5 pr-3">
                                                <Link
                                                    href={`/producto/${prod.slug}`}
                                                    className="inline-flex items-center gap-1 font-semibold text-(--fg) hover:text-(--accent-ink)"
                                                >
                                                    <span className="line-clamp-1">{prod.title}</span>
                                                    <IconExternalLink size={12} className="shrink-0" />
                                                </Link>
                                            </td>
                                            <td className="py-2.5 text-right text-(--fg-muted)">{prod.viewsCount}</td>
                                            <td className="py-2.5 text-right font-bold text-(--fg)">{prod.salesCount}</td>
                                            <td className="py-2.5 text-right">{prod.stock}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </div>
    );
}

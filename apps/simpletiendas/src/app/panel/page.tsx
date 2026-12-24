'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
    IconArrowRight,
    IconCheck,
    IconExternalLink,
    IconPlus,
    IconShieldCheck,
    IconSparkles,
} from '@tabler/icons-react';
import {
    PanelBlockHeader,
    PanelButtonLink,
    PanelCard,
    PanelList,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    PanelStatusBadge,
    SkeletonCard,
} from '@simple/ui/panel';
import { formatClp } from '@/lib/format';
import { tiendasFetch, type SellerOverviewResponse } from '@/lib/tiendas-api';

export default function SellerOverviewPage() {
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
                <PanelPageHeader title="Inicio" description="Resumen de tu vitrina, ventas directas y acciones pendientes." />
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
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
                <PanelPageHeader title="Inicio" description="Resumen de tu vitrina, ventas directas y acciones pendientes." />
                <PanelNotice tone="error">No pudimos cargar el resumen de tu tienda.</PanelNotice>
            </div>
        );
    }

    const { store, plan, metrics, lowStockProducts } = data;
    const hasPayments = store.mpConnected || store.acceptsBankTransfer || store.acceptsCashOnPickup;
    const hasProducts = metrics.activeProducts > 0;

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title={store.displayName}
                description={(
                    <span className="inline-flex flex-wrap items-center gap-2">
                        <PanelStatusBadge tone="accent" label={`Plan ${plan.name} · 0% comisión`} />
                        {store.isVerified ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                                <IconShieldCheck size={14} /> Verificada
                            </span>
                        ) : null}
                        <Link
                            href={`/tienda/${store.slug}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-(--accent-ink) hover:underline"
                        >
                            Ver vitrina /{store.slug} <IconExternalLink size={12} />
                        </Link>
                    </span>
                )}
                actions={(
                    <PanelButtonLink href="/panel/publicar" variant="primary" size="sm">
                        <IconPlus size={15} />
                        Publicar producto
                    </PanelButtonLink>
                )}
            />

            {/* Guía rápida de activación en 3 pasos */}
            {(!hasPayments || !hasProducts) ? (
                <PanelCard size="md" className="border-(--accent-border) bg-(--accent-soft)">
                    <PanelBlockHeader title="Deja tu tienda lista para vender en 3 pasos simples" />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <Link href="/panel/mi-tienda" className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5 text-xs transition-colors hover:border-(--accent-border)">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success-solid text-white">
                                <IconCheck size={13} />
                            </span>
                            <div>
                                <p className="font-semibold text-(--fg)">1. Identidad y envíos</p>
                                <p className="text-(--fg-muted)">Nombre, logo y tarifa de despacho o retiro.</p>
                            </div>
                        </Link>
                        <Link href="/panel/mi-tienda" className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5 text-xs transition-colors hover:border-(--accent-border)">
                            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-2xs font-bold ${hasPayments ? 'bg-success-solid text-(--accent-contrast)' : 'bg-(--button-primary-bg) text-white'}`}>
                                {hasPayments ? <IconCheck size={13} /> : '2'}
                            </span>
                            <div>
                                <p className="font-semibold text-(--fg)">2. Activa cómo cobras</p>
                                <p className="text-(--fg-muted)">{hasPayments ? 'Cobros listos (0% comisión).' : 'Conecta Mercado Pago o transferencia.'}</p>
                            </div>
                        </Link>
                        <Link href="/panel/publicar" className="flex items-start gap-2.5 rounded-xl border border-(--border) bg-(--surface) p-3.5 text-xs transition-colors hover:border-(--accent-border)">
                            <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-2xs font-bold ${hasProducts ? 'bg-success-solid text-(--accent-contrast)' : 'bg-(--button-primary-bg) text-white'}`}>
                                {hasProducts ? <IconCheck size={13} /> : '3'}
                            </span>
                            <div>
                                <p className="font-semibold text-(--fg)">3. Sube tu primer producto</p>
                                <p className="text-(--fg-muted)">{hasProducts ? `${metrics.activeProducts} publicado(s).` : 'Toma menos de 60 segundos.'}</p>
                            </div>
                        </Link>
                    </div>
                </PanelCard>
            ) : null}

            {/* Métricas estándar del ecosistema */}
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <PanelStatCard
                    label="Ventas directas"
                    value={formatClp(metrics.revenueClp)}
                    meta={metrics.paidOrdersCount === 1 ? '1 pedido pagado' : `${metrics.paidOrdersCount} pedidos pagados`}
                />
                <PanelStatCard
                    label="Comisión ahorrada"
                    value={formatClp(metrics.platformCommissionSavedClp)}
                    meta="vs. 16% marketplace tradicional"
                    icon={<IconSparkles size={16} />}
                    accent
                />
                <PanelStatCard
                    label="Productos activos"
                    value={metrics.maxActiveProducts != null ? `${metrics.activeProducts} / ${metrics.maxActiveProducts}` : String(metrics.activeProducts)}
                    meta={`${metrics.totalViews} visitas totales`}
                />
                <PanelStatCard
                    label="Por atender hoy"
                    value={String(metrics.pendingActionCount)}
                    meta={`${metrics.unansweredQuestionsCount} preguntas pendientes`}
                />
            </div>

            {/* Accesos operativos alineados a SimpleAutos / SimpleTickets */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Link href="/panel/productos" className="block">
                    <PanelCard size="md" className="flex items-center justify-between gap-4 transition-colors hover:border-(--accent-border)">
                        <div>
                            <p className="text-sm font-semibold text-(--fg)">Catálogo y migrador ML / Shopify</p>
                            <p className="mt-0.5 text-xs text-(--fg-muted)">Edita precios, stock, impulsos o importa tu catálogo completo.</p>
                        </div>
                        <IconArrowRight size={16} className="shrink-0 text-(--fg-muted)" />
                    </PanelCard>
                </Link>
                <Link href="/panel/difusion" className="block">
                    <PanelCard size="md" className="flex items-center justify-between gap-4 transition-colors hover:border-(--accent-border)">
                        <div>
                            <p className="text-sm font-semibold text-(--fg)">Difusión social y cartel QR</p>
                            <p className="mt-0.5 text-xs text-(--fg-muted)">Comparte en WhatsApp / Instagram e imprime tu QR oficial.</p>
                        </div>
                        <IconArrowRight size={16} className="shrink-0 text-(--fg-muted)" />
                    </PanelCard>
                </Link>
            </div>

            {/* Alertas de stock bajo */}
            {lowStockProducts.length > 0 ? (
                <PanelCard size="md">
                    <PanelBlockHeader
                        title="Productos con stock bajo"
                        actions={(
                            <Link href="/panel/productos" className="inline-flex items-center gap-1 text-xs font-semibold text-(--accent-ink) hover:underline">
                                Editar stock <IconArrowRight size={13} />
                            </Link>
                        )}
                    />
                    <PanelList>
                        {lowStockProducts.map((p, index) => (
                            <PanelListRow key={p.id} divider={index > 0} className="flex items-center justify-between px-4 py-3 text-xs">
                                <span className="font-medium text-(--fg)">{p.title}</span>
                                <span className="rounded-full bg-warning-subtle px-2.5 py-0.5 font-semibold text-warning">
                                    Quedan {p.stock} u.
                                </span>
                            </PanelListRow>
                        ))}
                    </PanelList>
                </PanelCard>
            ) : null}
        </div>
    );
}

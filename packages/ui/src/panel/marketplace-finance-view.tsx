'use client';

import { useEffect, useState } from 'react';
import { IconLoader2, IconTrendingUp } from '@tabler/icons-react';
import {
    FinanceSummaryCards,
    FinanceBarChart,
    PanelCard,
    PanelNotice,
    PanelPageHeader,
    type FinanceSummaryCard,
    type BarChartData,
} from '@simple/ui/panel';
import { fetchMarketplaceOperatorAnalytics, type MarketplaceOperatorAnalytics } from '@simple/utils';

const TITLES: Record<string, { title: string; description: string }> = {
    autos: {
        title: 'Finanzas',
        description: 'Resumen de publicaciones, visitas y contactos de tus avisos.',
    },
    propiedades: {
        title: 'Finanzas',
        description: 'Resumen de publicaciones, visitas y contactos de tus propiedades.',
    },
};

export function MarketplaceFinanceView({ vertical }: { vertical: 'autos' | 'propiedades' }) {
    const [analytics, setAnalytics] = useState<MarketplaceOperatorAnalytics | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void (async () => {
            const data = await fetchMarketplaceOperatorAnalytics(vertical);
            setAnalytics(data);
            setLoading(false);
        })();
    }, [vertical]);

    const copy = TITLES[vertical] ?? TITLES.autos;

    if (loading) {
        return (
            <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
                <PanelPageHeader title={copy.title} description={copy.description} />
                <div className="flex items-center gap-2 text-sm text-(--fg-muted)">
                    <IconLoader2 size={14} className="animate-spin" /> Cargando datos...
                </div>
            </div>
        );
    }

    if (!analytics) {
        return (
            <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
                <PanelPageHeader title={copy.title} description={copy.description} />
                <PanelNotice tone="neutral">
                    No pudimos cargar los datos. Intenta recargar la página.
                </PanelNotice>
            </div>
        );
    }

    const { summary, bySection } = analytics;
    const hasData = summary.totalListings > 0 || summary.views > 0;

    const cards: FinanceSummaryCard[] = [
        {
            label: 'Publicaciones',
            value: summary.totalListings.toString(),
        },
        {
            label: 'Visitas',
            value: summary.views.toLocaleString('es-CL'),
        },
        {
            label: 'Favoritos',
            value: summary.favorites.toLocaleString('es-CL'),
        },
        {
            label: 'Contactos',
            value: summary.leads.toLocaleString('es-CL'),
        },
    ];

    const sectionData: BarChartData[] = bySection.map((s) => ({
        label: s.label,
        value: s.views,
    }));

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <PanelPageHeader title={copy.title} description={copy.description} />

            <div className="grid gap-5">
                <FinanceSummaryCards cards={cards} />

                {!hasData ? (
                    <PanelCard size="lg" className="flex flex-col items-center gap-3 text-center py-10">
                        <div
                            className="w-12 h-12 rounded-2xl flex items-center justify-center bg-(--accent-soft) text-(--accent-ink)"
                        >
                            <IconTrendingUp size={22} />
                        </div>
                        <p className="text-base font-semibold text-(--fg)">
                            Sin datos aún
                        </p>
                        <p className="text-sm max-w-md text-(--fg-muted)">
                            Cuando tengas publicaciones activas con visitas y contactos, verás tus estadísticas aquí.
                        </p>
                    </PanelCard>
                ) : sectionData.length > 0 ? (
                    <PanelCard size="md">
                        <h3 className="mb-4 text-lg font-semibold tracking-tight">Visitas por sección</h3>
                        <FinanceBarChart data={sectionData} />
                    </PanelCard>
                ) : null}
            </div>
        </div>
    );
}

'use client';

import type { MarketplaceOperatorAnalytics } from '@simple/utils';
import { PanelNotice } from './panel-primitives.js';
import { PanelBarsCard, PanelNumbers } from './panel-numbers.js';
import { SimpleListCard } from '../layout/simple-tasks.js';

export type MarketplaceOperatorAnalyticsViewProps = {
    analytics: MarketplaceOperatorAnalytics | null;
    loading?: boolean;
};

const n = (value: number) => value.toLocaleString('es-CL');
const count = (value: number, one: string, many: string) => `${n(value)} ${value === 1 ? one : many}`;

export function MarketplaceOperatorAnalyticsView({ analytics, loading = false }: MarketplaceOperatorAnalyticsViewProps) {
    if (loading) return null;
    if (!analytics) return <PanelNotice tone="neutral">No pudimos cargar tus estadísticas. Recarga la página.</PanelNotice>;

    const { operator, summary, bySection, byStatus, topListings } = analytics;

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelNumbers
                signal={{ title: 'Visitas a tus avisos', value: n(summary.views), detail: `En ${count(summary.activeListings, 'aviso publicado', 'avisos publicados')}` }}
                rows={[
                    { label: 'Te escribieron', value: n(summary.leads) },
                    { label: 'Guardaron un aviso', value: n(summary.favorites) },
                    ...(summary.views > 0 ? [{ label: 'De cada 100 visitas, te escriben', value: n(summary.conversionRate ?? 0) }] : []),
                    ...(operator.followers > 0 ? [{ label: 'Te siguen', value: n(operator.followers) }] : []),
                ]}
            />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
                <SimpleListCard title="Tus avisos más vistos">
                    {topListings.length === 0 ? <li className="pb-4 text-(--fg-muted)">Publica un aviso para ver sus visitas.</li> : topListings.map((item) => (
                        <li key={item.id} className="simple-row">
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{item.title}</span>
                                <span className="simple-row__detail">{[item.sectionLabel, item.leads ? count(item.leads, 'contacto', 'contactos') : null, item.favorites ? count(item.favorites, 'guardado', 'guardados') : null].filter(Boolean).join(', ')}</span>
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">{count(item.views, 'visita', 'visitas')}</span>
                        </li>
                    ))}
                </SimpleListCard>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
                    {summary.views > 0 && bySection.length > 1 ? (
                        <PanelBarsCard title="Dónde te ven más" of={summary.views} items={bySection.map((row) => ({ key: row.section, label: row.label, hint: count(row.count, 'aviso', 'avisos'), value: count(row.views, 'visita', 'visitas'), amount: row.views }))} />
                    ) : null}
                    {byStatus.length > 0 ? (
                        <PanelBarsCard title="Cómo están tus avisos" of={summary.totalListings} items={byStatus.map((row) => ({ key: row.status, label: row.label, value: n(row.count), amount: row.count }))} />
                    ) : null}
                </div>
            </div>
        </div>
    );
}

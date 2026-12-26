'use client';

import { useCallback, useMemo } from 'react';
import { PanelInsightsPage, PanelInsightsView, PanelRankCard } from '@simple/ui/panel';
import type { InsightPeriod } from '@simple/utils';
import type { Serenata } from '@/lib/serenatas-api';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
import { panelSectionHref } from '@/lib/panel-routes';
import { resolveSerenataBusinessTimezone } from '@/lib/serenata-dates';
import { serenataInsights } from '@/lib/serenata-insights';
import { money } from '@/components/panel/shared';

const units = ['serenata', 'serenatas'] as const;
const noMovement = ({ totals }: ReturnType<typeof serenataInsights>) => totals.completed + totals.cancelled === 0;

export function EstadisticasView({ requests, work }: { requests: Serenata[]; work: Serenata[] }) {
    const { mariachi } = useMyMariachi({ enabled: true });
    const timezone = resolveSerenataBusinessTimezone(mariachi);
    // Solicitudes y trabajo llegan por separado; una misma serenata puede venir en los dos.
    const serenatas = useMemo(() => [...new Map([...requests, ...work].map((item) => [item.id, item])).values()], [requests, work]);
    const load = useCallback(async (period: InsightPeriod) => serenataInsights(serenatas, period, timezone), [serenatas, timezone]);

    return (
        <PanelInsightsPage load={load} isEmpty={noMovement} empty="Cuando realices una serenata verás aquí cuánto ganas y de dónde llegan tus clientes.">
            {(data, busy) => (
                <PanelInsightsView
                    data={data}
                    busy={busy}
                    action={(lead) => (lead === 'earned' ? { label: 'Ver mis cobros', href: panelSectionHref('finanzas') } : undefined)}
                    metrics={[
                        { key: 'earned', label: 'Ganado', title: 'Ganaste', money, lead: true },
                        { key: 'completed', label: 'Serenatas realizadas', unit: units, lead: true },
                        { key: 'average', label: 'Promedio por serenata', money, dashAtZero: true },
                        { key: 'fromApp', label: 'Llegaron por Simple' },
                        { key: 'rating', label: 'Nota de tus clientes', money: (value) => `${value.toLocaleString('es-CL')} de 5`, dashAtZero: true, detail: null },
                        { key: 'cancelled', label: 'Canceladas' },
                    ]}
                >
                    <PanelRankCard title="De dónde llegan" unit={units} money={money} items={data.lists.sources} />
                    <PanelRankCard title="Dónde tocas más" unit={units} money={money} items={data.lists.places} />
                </PanelInsightsView>
            )}
        </PanelInsightsPage>
    );
}

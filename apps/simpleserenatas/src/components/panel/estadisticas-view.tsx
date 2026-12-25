'use client';

import { useMemo } from 'react';
import { PanelBarsCard, PanelCard, PanelEmptyState, PanelMonthsCard, PanelNumbers } from '@simple/ui/panel';
import type { Serenata } from '@/lib/serenatas-api';
import { money } from '@/components/panel/shared';

export function EstadisticasView({ requests, work }: { requests: Serenata[]; work: Serenata[] }) {
    // Solicitudes y trabajo llegan por separado; una misma serenata puede venir en los dos.
    const serenatas = useMemo(() => [...new Map([...requests, ...work].map((item) => [item.id, item])).values()], [requests, work]);

    const stats = useMemo(() => {
        const completed = serenatas.filter((item) => item.status === 'completed');
        const earned = completed.reduce((sum, item) => sum + (item.price ?? 0), 0);
        const rated = completed.filter((item) => item.clientRating != null);
        const rating = rated.length ? rated.reduce((sum, item) => sum + (item.clientRating ?? 0), 0) / rated.length : null;
        const byMonth = new Map<string, number>();
        for (const item of completed) byMonth.set(item.eventDate.slice(0, 7), (byMonth.get(item.eventDate.slice(0, 7)) ?? 0) + (item.price ?? 0));
        const months = [...byMonth].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([month, amount]) => ({
            key: month,
            label: new Date(`${month}-01T12:00:00`).toLocaleDateString('es-CL', { month: 'short' }),
            amount,
            text: money(amount),
        }));
        const own = serenatas.filter((item) => item.source === 'own_lead').length;
        return { completed: completed.length, earned, rating, months, own, platform: serenatas.length - own };
    }, [serenatas]);

    if (serenatas.length === 0) {
        return <PanelCard><PanelEmptyState title="Aún no hay nada que medir" description="Con tu primera serenata verás aquí cuánto ganas y de dónde llegan tus clientes." /></PanelCard>;
    }

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <PanelNumbers
                signal={{ title: 'Has ganado', value: money(stats.earned), detail: stats.completed === 1 ? 'En 1 serenata realizada' : `En ${stats.completed} serenatas realizadas` }}
                rows={[
                    { label: 'Te pidieron', value: serenatas.length === 1 ? '1 serenata' : `${serenatas.length} serenatas` },
                    ...(stats.completed > 0 ? [{ label: 'Promedio por serenata', value: money(Math.round(stats.earned / stats.completed)) }] : []),
                    ...(stats.rating !== null ? [{ label: 'Nota de tus clientes', value: `${stats.rating.toLocaleString('es-CL', { maximumFractionDigits: 1 })} de 5` }] : []),
                ]}
            />
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2">
                {stats.months.length > 1 ? <PanelMonthsCard title="Lo que ganaste por mes" months={stats.months} empty="" /> : null}
                <PanelBarsCard
                    title="De dónde llegan"
                    of={serenatas.length}
                    items={[
                        { key: 'own', label: 'Clientes tuyos', value: stats.own, amount: stats.own },
                        { key: 'platform', label: 'Por Simple', value: stats.platform, amount: stats.platform },
                    ]}
                />
            </div>
        </div>
    );
}

'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconChartBar, IconRefresh, IconUsers } from '@tabler/icons-react';
import { API_BASE } from '@simple/config';
import { ModernSelect } from '@simple/ui';
import {
    PanelButton,
    PanelEmptyState,
    PanelList,
    PanelListHeader,
    PanelListRow,
    PanelNotice,
    PanelPageHeader,
    PanelStatCard,
    SkeletonList,
} from '@simple/ui/panel';

type Vertical = 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'tiendas';

type UsageSummary = {
    since: string;
    days: number;
    totals: { users: number; views: number };
    sections: Array<{ section: string; views: number; users: number }>;
    daily: Array<{ day: string; users: number }>;
};

const VERTICALS: Array<{ value: Vertical; label: string }> = [
    { value: 'tiendas', label: 'SimpleTiendas' },
    { value: 'tickets', label: 'SimpleTickets' },
    { value: 'agenda', label: 'SimpleAgenda' },
    { value: 'autos', label: 'SimpleAutos' },
    { value: 'propiedades', label: 'SimplePropiedades' },
    { value: 'serenatas', label: 'SimpleSerenatas' },
];

const RANGES = [
    { value: '7', label: 'Últimos 7 días' },
    { value: '30', label: 'Últimos 30 días' },
    { value: '90', label: 'Últimos 90 días' },
];

/** Uso del panel: qué secciones se abren y cuántas personas distintas las usan. */
export function AdminPanelUsageDashboard() {
    const [vertical, setVertical] = useState<Vertical>('agenda');
    const [days, setDays] = useState('30');
    const [data, setData] = useState<UsageSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await fetch(`${API_BASE}/api/platform/usage/summary?vertical=${vertical}&days=${days}`, { credentials: 'include' });
            const json = await response.json().catch(() => null) as ({ ok: boolean; error?: string } & UsageSummary) | null;
            if (!response.ok || !json?.ok) throw new Error(json?.error ?? 'No pudimos cargar el uso del panel.');
            setData(json);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos cargar el uso del panel.');
            setData(null);
        } finally {
            setLoading(false);
        }
    }, [vertical, days]);

    useEffect(() => { void load(); }, [load]);

    const maxUsers = Math.max(1, ...(data?.sections.map((row) => row.users) ?? [1]));
    const peak = Math.max(0, ...(data?.daily.map((row) => row.users) ?? [0]));

    return (
        <div className="container-app panel-page py-6">
            <PanelPageHeader
                title="Uso del panel"
                description="Qué secciones abre la gente y cuántas personas distintas las usan. Solo cuenta visitas: nunca lo que hay dentro."
                actions={<PanelButton variant="secondary" onClick={() => void load()} disabled={loading}><IconRefresh size={16} /> Actualizar</PanelButton>}
            />

            <div className="mb-5 flex flex-wrap gap-3">
                <div className="w-56">
                    <ModernSelect value={vertical} onChange={(value) => setVertical(value as Vertical)} options={VERTICALS} ariaLabel="Plataforma" />
                </div>
                <div className="w-48">
                    <ModernSelect value={days} onChange={setDays} options={RANGES} ariaLabel="Periodo" />
                </div>
            </div>

            {error ? <PanelNotice tone="error" className="mb-5">{error}</PanelNotice> : null}

            {data ? (
                <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <PanelStatCard label="Personas que usaron el panel" value={String(data.totals.users)} meta={`Desde el ${data.since}`} icon={<IconUsers size={17} />} />
                    <PanelStatCard label="Secciones abiertas" value={String(data.totals.views)} meta="Visitas en total" icon={<IconChartBar size={17} />} />
                    <PanelStatCard label="Día con más personas" value={String(peak)} meta="Personas distintas en un día" />
                </div>
            ) : null}

            {loading ? (
                <SkeletonList count={6} />
            ) : !data || data.sections.length === 0 ? (
                <PanelEmptyState title="Todavía no hay visitas" description="Las visitas aparecen apenas alguien entra a su panel." />
            ) : (
                <PanelList>
                    <PanelListHeader className="grid-cols-[minmax(0,1fr)_7rem_7rem]">
                        <span>Sección</span>
                        <span className="text-right">Personas</span>
                        <span className="text-right">Visitas</span>
                    </PanelListHeader>
                    {data.sections.map((row) => (
                        <PanelListRow key={row.section} className="grid-cols-[minmax(0,1fr)_7rem_7rem] items-center">
                            <div className="min-w-0">
                                <p className="truncate font-mono text-xs text-fg">{row.section}</p>
                                <div className="mt-1.5 h-1.5 rounded-full bg-(--bg-subtle)">
                                    <div className="h-1.5 rounded-full bg-(--accent)" style={{ width: `${Math.round((row.users / maxUsers) * 100)}%` }} />
                                </div>
                            </div>
                            <span className="text-right text-sm font-semibold tabular-nums">{row.users}</span>
                            <span className="text-right text-sm tabular-nums text-fg-secondary">{row.views}</span>
                        </PanelListRow>
                    ))}
                </PanelList>
            )}
        </div>
    );
}

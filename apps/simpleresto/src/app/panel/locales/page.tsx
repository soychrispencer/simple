'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconArrowRight, IconBuildingStore, IconPlus, IconTrendingDown, IconTrendingUp } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelNotice, PanelPageFrame, PanelScrollModal, SkeletonList, usePanelConfirm, useToast } from '@simple/ui/panel';
import { LocationForm } from '@/components/locations/location-form';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { RowMenu } from '@/components/ui/row-menu';
import { StatTile } from '@/components/ui/stat-tile';
import { branchesApi, type BranchOverview } from '@/lib/growth-api';
import { hoursLabel } from '@/lib/team-week';

type Branch = BranchOverview['locations'][number];
const WAIT_ALERT_MINUTES = 15;

function Trend({ branch }: { branch: Branch }) {
    if (branch.previousMinor === 0) return <span className="text-fg-muted">Sin ventas a esta hora la semana pasada</span>;
    const change = Math.round((branch.salesMinor / branch.previousMinor - 1) * 100);
    const Icon = change < 0 ? IconTrendingDown : IconTrendingUp;
    return <span className="inline-flex items-center gap-1.5"><Icon size={16} stroke={1.8} aria-hidden />{change > 0 ? '+' : ''}{change}% frente a la semana pasada a esta hora</span>;
}

/** Todos los locales del negocio de un vistazo, y el alta de uno nuevo. */
export default function BranchesPage() {
    const router = useRouter();
    const { toast } = useToast();
    const { confirm } = usePanelConfirm();
    const { state, activeLocation, setActiveLocationId, upsertLocation, reload, can } = useResto();
    const [overview, setOverview] = useState<BranchOverview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const locations = state.status === 'ready' ? state.context.locations : [];
    const count = locations.length;
    const seesSales = can('sales:read');

    useEffect(() => {
        if (!seesSales) return;
        let cancelled = false;
        const load = () => void branchesApi.overview().then((result) => {
            if (cancelled) return;
            if (result.ok) setOverview(result.data);
            setError(result.ok ? null : result.error.message);
        });
        load();
        const timer = setInterval(load, 60_000);
        return () => { cancelled = true; clearInterval(timer); };
    }, [count, seesSales]);

    function enter(id: string) {
        setActiveLocationId(id);
        router.push('/panel');
    }
    async function archive(branch: Branch) {
        if (!await confirm({ title: `¿Cerrar ${branch.name}?`, message: 'Deja de recibir pedidos y desaparece del panel. Sus ventas y su historia se conservan.', confirmLabel: 'Cerrar local', tone: 'danger' })) return;
        const result = await branchesApi.archive(branch.id);
        if (!result.ok) return toast(result.error.message, 'error');
        toast(`${branch.name} quedó cerrado.`, 'success');
        await reload();
    }

    if (!seesSales) return <PanelPageFrame><PanelNotice tone="info">Solo quien administra el negocio ve el resumen de todos los locales.</PanelNotice></PanelPageFrame>;
    const rows = overview?.locations ?? [];
    const currencies = new Set(rows.map((row) => row.currency));
    const sum = (pick: (row: Branch) => number) => rows.reduce((total, row) => total + pick(row), 0);
    const best = Math.max(1, ...rows.map((row) => row.salesMinor));

    return (
        <PanelPageFrame>
            <RestoPageHeader
                eyebrow={state.status === 'ready' ? state.context.business.name : undefined}
                title="Locales"
                description="Lo que pasa hoy en cada local. Entra a uno para operarlo."
                actions={can('location:manage') ? <PanelButton variant="primary" className="h-11 px-5" onClick={() => setAdding(true)}><IconPlus size={18} stroke={2} /> Agregar local</PanelButton> : null}
            />
            {error ? <div className="mt-6"><PanelNotice tone="error">{error}</PanelNotice></div> : null}
            {!overview && !error ? <div className="mt-8"><SkeletonList count={3} /></div> : null}
            {rows.length > 1 ? (
                <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {/* Pesos y soles no se suman. */}
                    {currencies.size === 1 ? <StatTile label="Ventas de hoy" value={formatMoney({ amountMinor: sum((row) => row.salesMinor), currency: rows[0].currency as CurrencyCode })} hint={`En ${rows.length} locales`} /> : null}
                    <StatTile label="Cobros" value={sum((row) => row.paymentCount)} />
                    <StatTile label="Pedidos abiertos" value={sum((row) => row.openOrders)} />
                    <StatTile label="Cajas abiertas" value={`${rows.filter((row) => row.tillOpen).length} de ${rows.length}`} />
                </div>
            ) : null}
            {rows.length > 0 ? (
                <ul className="mt-6 grid gap-4 lg:grid-cols-2">
                    {rows.map((branch) => {
                        const late = branch.waitingMinutes !== null && branch.waitingMinutes >= WAIT_ALERT_MINUTES;
                        return (
                            <li key={branch.id} className="rp-surface grid gap-5 p-5 sm:p-6">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="rp-quick-icon"><IconBuildingStore size={20} stroke={1.8} /></span>
                                        <div className="min-w-0">
                                            <h2 className="truncate text-base font-semibold tracking-tight">{branch.name}</h2>
                                            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-fg-muted">
                                                <span className="rp-status" data-tone={branch.tillOpen ? 'success' : undefined}>{branch.tillOpen ? 'Caja abierta' : 'Caja cerrada'}</span>
                                                {branch.id === activeLocation?.id ? 'Lo estás operando' : null}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="shrink-0">
                                        {rows.length > 1 && can('location:manage') ? <RowMenu label={`Más acciones de ${branch.name}`} items={[{ label: 'Cerrar local', tone: 'danger', onSelect: () => void archive(branch) }]} /> : null}
                                    </div>
                                </div>
                                <div>
                                    <p className="rp-stat-value">{formatMoney({ amountMinor: branch.salesMinor, currency: branch.currency as CurrencyCode })}</p>
                                    <p className="mt-1 text-[13px] text-fg-secondary"><Trend branch={branch} /></p>
                                    {rows.length > 1 && currencies.size === 1 ? <progress className="rq-meter mt-4" max={best} value={branch.salesMinor} aria-label={`Ventas de ${branch.name} frente al local que más vende`} /> : null}
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                                    <p className="text-sm text-fg-secondary">
                                        {branch.openOrders === 0 ? 'Sin pedidos abiertos' : `${branch.openOrders} ${branch.openOrders === 1 ? 'pedido abierto' : 'pedidos abiertos'}`}
                                        {late ? <span className="font-semibold text-(--color-error)"> · uno espera hace {hoursLabel(branch.waitingMinutes ?? 0)}</span> : null}
                                    </p>
                                    <button type="button" className="rp-text-button inline-flex items-center gap-1.5" onClick={() => enter(branch.id)}>Entrar <IconArrowRight size={16} stroke={2} aria-hidden /></button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            ) : null}
            <PanelScrollModal open={adding} onClose={() => setAdding(false)} title="Agregar local" size="lg">
                <LocationForm sources={activeLocation ? [activeLocation, ...locations.filter((item) => item.id !== activeLocation.id)] : locations} onCreated={(location) => {
                    upsertLocation(location);
                    setAdding(false);
                    toast(`${location.name} está listo.`, 'success');
                }} />
            </PanelScrollModal>
        </PanelPageFrame>
    );
}

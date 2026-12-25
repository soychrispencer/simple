'use client';

import { localDateKey } from '@simple/utils';
import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
    PanelBlockHeader,
    PanelButton,
    PanelCard,
    PanelEmptyState,
    PanelNotice,
    PanelField,
    PanelNumbers,
    PanelScrollModal,
    PanelStatusBadge,
} from '@simple/ui/panel';
import { ModernSelect } from '@simple/ui/forms';
import { SimpleTabs } from '@simple/ui/layout';
import {
    serenatasApi,
    type MusicianPayout,
    type SerenatasUser,
    type Serenata,
    type SerenataGroup,
    type SerenataMePlan,
} from '@/lib/serenatas-api';
import {
    buildFinanceMovements,
    buildOwnerFinanceSummary,
    currentMonthRange,
    type FinancePeriodRange,
} from '@/lib/owner-finance-summary';
import {
    finanzasTabFromSearch,
    finanzasTabLabel,
    type FinanzasTab,
    FINANZAS_TABS,
} from '@/lib/finanzas-tab';
import { money, serenataStatusLabel, serenataStatusTone } from '../shared';
import { useSerenataPanelFormat } from '@/hooks/use-serenata-panel-format';
import { FinanzasPayoutModal } from './finanzas-payout-modal';

function periodPresets(): Array<{ key: string; label: string; range: FinancePeriodRange }> {
    const month = currentMonthRange();
    const now = new Date();
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    const last90 = new Date(now);
    last90.setDate(last90.getDate() - 90);
    return [
        { key: 'month', label: 'Este mes', range: month },
        {
            key: 'last-month',
            label: 'Mes anterior',
            range: {
                from: localDateKey(lastMonthStart),
                to: localDateKey(lastMonthEnd),
            },
        },
        {
            key: '90d',
            label: 'Últimos 90 días',
            range: { from: localDateKey(last90), to: month.to },
        },
    ];
}

export function FinanzasView({
    serenatas,
    groups,
    accountUser,
    refresh,
}: {
    serenatas: Serenata[];
    groups: SerenataGroup[];
    accountUser: SerenatasUser | null;
    refresh: () => Promise<void>;
}) {
    const fmt = useSerenataPanelFormat(true);
    const router = useRouter();
    const pathname = usePathname() ?? '/panel/finanzas';
    const searchParams = useSearchParams();
    const tab = finanzasTabFromSearch(searchParams.toString());
    const [periodKey, setPeriodKey] = useState('month');
    const [ownerPlan, setOwnerPlan] = useState<SerenataMePlan | null>(null);
    const [payouts, setPayouts] = useState<MusicianPayout[]>([]);
    const [payoutFilter, setPayoutFilter] = useState<'all' | 'pending' | 'paid'>('all');
    const [loadingPayouts, setLoadingPayouts] = useState(false);
    const [payoutSerenata, setPayoutSerenata] = useState<Serenata | null>(null);
    const [payoutUpdatingId, setPayoutUpdatingId] = useState<string | null>(null);
    const [settling, setSettling] = useState<{ movementId: string; reference: string } | null>(null);
    const [payoutError, setPayoutError] = useState('');
    const canManageOwnerPayout = accountUser?.role === 'admin' || accountUser?.role === 'superadmin';

    const period = useMemo(
        () => periodPresets().find((entry) => entry.key === periodKey)?.range ?? currentMonthRange(),
        [periodKey],
    );

    const summary = useMemo(
        () => buildOwnerFinanceSummary(serenatas, ownerPlan, period, payouts),
        [serenatas, ownerPlan, period, payouts],
    );

    const movements = useMemo(
        () => buildFinanceMovements(serenatas, ownerPlan, period),
        [serenatas, ownerPlan, period],
    );

    const filteredPayouts = useMemo(() => {
        if (payoutFilter === 'all') return payouts;
        return payouts.filter((p) => p.status === payoutFilter);
    }, [payouts, payoutFilter]);

    const serenatasForPayout = useMemo(
        () => serenatas
            .filter((item) => item.groupId && ['scheduled', 'completed'].includes(item.status))
            .slice(0, 12),
        [serenatas],
    );

    useEffect(() => {
        void serenatasApi.mePlan().then((response) => {
            if (response.ok) setOwnerPlan(response);
        });
    }, []);

    useEffect(() => {
        let cancelled = false;
        setLoadingPayouts(true);
        void serenatasApi.ownerMusicianPayouts().then((response) => {
            if (cancelled) return;
            setPayouts(response.ok ? response.items : []);
            setLoadingPayouts(false);
        });
        return () => { cancelled = true; };
    }, []);

    function setTab(next: FinanzasTab) {
        const params = new URLSearchParams(searchParams.toString());
        if (next === 'resumen') params.delete('tab');
        else params.set('tab', next);
        const query = params.toString();
        router.replace(query ? `${pathname}?${query}` : pathname);
    }

    function exportMovementsCsv() {
        const header = ['fecha', 'hora', 'destinatario', 'origen', 'estado', 'bruto_clp', 'costo_simple_clp', 'neto_clp', 'cobro'];
        const rows = movements.map((row) => [
            row.eventDate,
            row.eventTime ?? '',
            row.recipientName,
            row.source,
            row.status,
            String(row.price ?? 0),
            String(row.commissionClp ?? 0),
            String(row.netClp ?? 0),
            row.collectionMethod ?? '',
        ]);
        const csv = [header, ...rows]
            .map((cols) => cols.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
            .join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `finanzas-movimientos-${period.from}_a_${period.to}.csv`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    async function reloadPayouts() {
        const response = await serenatasApi.ownerMusicianPayouts();
        if (response.ok) setPayouts(response.items);
        await refresh();
    }

    async function markOwnerPayout(
        movement: (typeof movements)[number],
        status: 'pending' | 'paid',
        reference = '',
    ) {
        if (movement.source !== 'platform_lead') return;
        setPayoutUpdatingId(movement.id);
        setPayoutError('');
        const response = await serenatasApi.markOwnerPayout(movement.id, {
            status,
            amount: movement.netClp ?? movement.price ?? undefined,
            reference: reference.trim() || null,
        });
        setPayoutUpdatingId(null);
        if (!response.ok) {
            setPayoutError('No pudimos guardar la liquidación. Inténtalo nuevamente.');
            return;
        }
        setSettling(null);
        await refresh();
    }

    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 max-w-full flex-1">
                    <SimpleTabs label="Sección de finanzas" value={tab} onChange={setTab} items={FINANZAS_TABS.map((id) => ({ id, label: finanzasTabLabel(id) }))} />
                </div>
                <div className="w-full sm:w-56"><ModernSelect
                    value={periodKey}
                    onChange={setPeriodKey}
                    options={periodPresets().map((entry) => ({ value: entry.key, label: entry.label }))}
                    ariaLabel="Período"
                /></div>
            </div>

            {tab === 'resumen' ? (
                <PanelNumbers
                    signal={{
                        title: 'Por tus serenatas',
                        value: money(summary.netEstimatedClp),
                        detail: summary.serenataCount === 1 ? '1 serenata confirmada o realizada' : `${summary.serenataCount} serenatas confirmadas o realizadas`,
                    }}
                    rows={[
                        ...(summary.commissionClp > 0 ? [{ label: 'Comisión de Simple', value: money(summary.commissionClp) }] : []),
                        ...(summary.paidMusicianPayoutsClp + summary.pendingMusicianPayoutsClp > 0 ? [
                            { label: 'Pagado a músicos', value: money(summary.paidMusicianPayoutsClp) },
                            { label: 'Falta pagar a músicos', value: money(summary.pendingMusicianPayoutsClp) },
                            { label: 'Te queda', value: money(summary.netAfterMusiciansClp - summary.pendingMusicianPayoutsClp) },
                        ] : [
                            { label: 'De clientes tuyos', value: summary.ownCount },
                            { label: 'Por Simple', value: summary.platformCount },
                        ]),
                    ]}
                />
            ) : null}

            {tab === 'movimientos' ? (
                <PanelCard size="md">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                        <PanelBlockHeader title="Movimientos" />
                        <PanelButton size="sm" variant="secondary" onClick={exportMovementsCsv} disabled={movements.length === 0}>
                            Exportar
                        </PanelButton>
                    </div>
                    {movements.length === 0 ? (
                        <PanelEmptyState title="Sin movimientos" description="No hay serenatas en este período." />
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[640px] text-left text-sm">
                                <thead>
                                    <tr className="border-b text-xs border-(--border) text-(--fg-muted)">
                                        <th className="py-2 pr-3 font-medium">Fecha</th>
                                        <th className="py-2 pr-3 font-medium">Para quién</th>
                                        <th className="py-2 pr-3 font-medium">Origen</th>
                                        <th className="py-2 pr-3 font-medium">Estado</th>
                                        {canManageOwnerPayout ? (
                                            <th className="py-2 pr-3 font-medium">Liquidación dueño</th>
                                        ) : null}
                                        <th className="py-2 pr-3 font-medium text-right">Precio</th>
                                        <th className="py-2 pr-3 font-medium text-right">Recibes</th>
                                        <th className="py-2 font-medium">Cobro</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {movements.map((row) => (
                                        <tr key={row.id} className="border-b border-(--border)">
                                            <td className="py-2.5 pr-3 text-(--fg-muted)">
                                                {fmt.formatDate(row.eventDate)}
                                                {row.eventTime ? ` ${row.eventTime}` : ''}
                                            </td>
                                            <td className="py-2.5 pr-3 font-medium text-(--fg)">{row.recipientName}</td>
                                            <td className="py-2.5 pr-3 text-(--fg-muted)">
                                                {row.source === 'own_lead' ? 'Cliente tuyo' : 'Por Simple'}
                                            </td>
                                            <td className="py-2.5 pr-3">
                                                <PanelStatusBadge
                                                    size="sm"
                                                    tone={serenataStatusTone(row.status)}
                                                    label={serenataStatusLabel(row.status)}
                                                />
                                            </td>
                                            {canManageOwnerPayout ? (
                                                <td className="py-2.5 pr-3">
                                                    {row.source !== 'platform_lead' ? (
                                                        <span className="text-xs text-(--fg-muted)">No aplica</span>
                                                    ) : (
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <PanelStatusBadge
                                                                size="sm"
                                                                tone={row.ownerPayoutStatus === 'paid' ? 'success' : 'warning'}
                                                                label={row.ownerPayoutStatus === 'paid' ? 'Liquidado' : 'Pendiente'}
                                                            />
                                                            <PanelButton
                                                                size="sm"
                                                                variant="secondary"
                                                                disabled={payoutUpdatingId === row.id}
                                                                onClick={() => {
                                                                    if (row.ownerPayoutStatus === 'paid') void markOwnerPayout(row, 'pending');
                                                                    else { setPayoutError(''); setSettling({ movementId: row.id, reference: row.ownerPayoutReference ?? '' }); }
                                                                }}
                                                            >
                                                                {row.ownerPayoutStatus === 'paid' ? 'Marcar pendiente' : 'Marcar liquidado'}
                                                            </PanelButton>
                                                        </div>
                                                    )}
                                                </td>
                                            ) : null}
                                            <td className="py-2.5 pr-3 text-right tabular-nums">{money(row.price)}</td>
                                            <td className="py-2.5 pr-3 text-right tabular-nums text-(--accent-ink)">{money(row.netClp)}</td>
                                            <td className="py-2.5 text-(--fg-muted)">{row.collectionMethod ?? '–'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </PanelCard>
            ) : null}

            {tab === 'musicos' ? (
                <div className="space-y-4">
                    <PanelCard size="md">
                        <PanelBlockHeader
                            title="Pagar a tus músicos"
                            description="Elige la serenata y anota cuánto le toca a cada uno."
                            className="mb-4"
                        />
                        {serenatasForPayout.length === 0 ? (
                            <PanelNotice tone="neutral">
                                Cuando confirmes una serenata con tu grupo, aparecerá aquí.
                            </PanelNotice>
                        ) : (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {serenatasForPayout.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        className="rounded-card border px-4 py-3 text-left transition-colors hover:border-(--accent-border) hover:bg-(--bg-subtle) border-(--border) bg-(--surface)"
                                        onClick={() => setPayoutSerenata(item)}
                                    >
                                        <p className="font-semibold text-(--fg)">{item.recipientName}</p>
                                        <p className="mt-1 text-xs text-(--fg-muted)">
                                            {fmt.formatDate(item.eventDate)}, {money(item.price)}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        )}
                    </PanelCard>

                    <PanelCard size="md">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <PanelBlockHeader title="Pagos anotados" />
                            <SimpleTabs
                                filter
                                soft
                                bleed={false}
                                label="Filtrar pagos"
                                value={payoutFilter}
                                onChange={setPayoutFilter}
                                items={[{ id: 'all', label: 'Todos' }, { id: 'pending', label: 'Pendientes' }, { id: 'paid', label: 'Pagados' }]}
                            />
                        </div>
                        {loadingPayouts ? (
                            <p className="text-sm text-(--fg-muted)">Cargando…</p>
                        ) : filteredPayouts.length === 0 ? (
                            <PanelEmptyState
                                title="Sin pagos registrados"
                                description="Elige una serenata y reparte los montos."
                            />
                        ) : (
                            <div className="space-y-2">
                                {filteredPayouts.map((payout) => (
                                    <div
                                        key={payout.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-card border px-4 py-3 bg-(--surface) border-(--border)"
                                    >
                                        <div className="min-w-0">
                                            <p className="font-medium text-(--fg)">
                                                {payout.musicianName ?? 'Músico'}
                                                <span className="font-normal text-(--fg-muted)">
                                                    {', '}
                                                    {payout.recipientName}
                                                </span>
                                            </p>
                                            <p className="text-xs text-(--fg-muted)">
                                                {payout.eventDate ? fmt.formatDate(payout.eventDate) : ''}
                                                {payout.paymentMethod ? `, ${payout.paymentMethod}` : ''}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="font-semibold tabular-nums text-(--fg)">{money(payout.amount)}</span>
                                            <PanelStatusBadge
                                                size="sm"
                                                tone={payout.status === 'paid' ? 'success' : 'warning'}
                                                label={payout.status === 'paid' ? 'Pagado' : 'Pendiente'}
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </PanelCard>
                </div>
            ) : null}

            {payoutError && !settling ? <PanelNotice tone="error">{payoutError}</PanelNotice> : null}

            {settling ? (
                <PanelScrollModal title="Marcar como liquidado" size="sm" onClose={() => setSettling(null)}>
                    <form
                        className="space-y-4"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const movement = movements.find((item) => item.id === settling.movementId);
                            if (movement) void markOwnerPayout(movement, 'paid', settling.reference);
                        }}
                    >
                        <PanelField label="Referencia de liquidación" hint="Opcional. Por ejemplo, el número de la transferencia.">
                            <input className="form-input" value={settling.reference} onChange={(event) => setSettling({ ...settling, reference: event.target.value })} />
                        </PanelField>
                        {payoutError ? <PanelNotice tone="error">{payoutError}</PanelNotice> : null}
                        <div className="flex justify-end gap-2">
                            <PanelButton type="button" variant="secondary" size="sm" onClick={() => setSettling(null)}>Cancelar</PanelButton>
                            <PanelButton type="submit" size="sm" disabled={payoutUpdatingId === settling.movementId}>Marcar liquidado</PanelButton>
                        </div>
                    </form>
                </PanelScrollModal>
            ) : null}

            {payoutSerenata ? (
                <FinanzasPayoutModal
                    serenata={payoutSerenata}
                    groups={groups}
                    open
                    onClose={() => setPayoutSerenata(null)}
                    onSaved={() => void reloadPayouts()}
                />
            ) : null}
        </div>
    );
}

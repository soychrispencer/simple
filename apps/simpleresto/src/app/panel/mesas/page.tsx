'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { IconCalendarEvent, IconArmchair, IconBellRinging, IconClock, IconEdit, IconPlus, IconPrinter, IconUsers } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelEmptyState, PanelNotice, PanelPageFrame, SkeletonList, useToast } from '@simple/ui/panel';
import { isOpenOrder, useLiveOrders } from '@/components/live-orders-context';
import { LiveIndicator } from '@/components/orders/live-indicator';
import { clockLabel, shortElapsedLabel, useNow } from '@/components/orders/use-now';
import { useResto } from '@/components/resto-context';
import { AddTablesModal } from '@/components/tables/add-tables-modal';
import { FloorPlan } from '@/components/tables/floor-plan';
import { TABLE_STATE_LABEL, TableDetailModal } from '@/components/tables/table-detail-modal';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { createIdempotencyKey, restoApi, type RestoTable } from '@/lib/resto-api';

/** Siguiente número libre para "Mesa N" según las mesas que ya existen. */
function nextTableNumber(tables: RestoTable[]): number {
    const numbers = tables.map((table) => Number(/(\d+)\s*$/.exec(table.name)?.[1] ?? 0));
    return Math.max(0, ...numbers) + 1;
}

const VIEW_KEY = 'simpleresto:tables-view';

export default function MesasPage() {
    const { activeLocation, can, upsertLocation } = useResto();
    const live = useLiveOrders();
    const { toast } = useToast();
    const now = useNow();
    const [adding, setAdding] = useState(false);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [enabling, setEnabling] = useState(false);
    const [plan, setPlan] = useState(false);
    const [editing, setEditing] = useState(false);
    useEffect(() => {
        try {
            setPlan(window.localStorage.getItem(VIEW_KEY) === 'plan');
        } catch {
            // sin almacenamiento: se parte por la lista
        }
    }, []);
    function show(next: boolean) {
        setPlan(next);
        setEditing(false);
        try {
            window.localStorage.setItem(VIEW_KEY, next ? 'plan' : 'list');
        } catch {
            // sin persistencia
        }
    }

    const zones = useMemo(() => {
        const byZone = new Map<string, RestoTable[]>();
        for (const table of live.tables) {
            const key = table.zone?.trim() || '';
            byZone.set(key, [...(byZone.get(key) ?? []), table]);
        }
        // Las mesas sin zona van primero; luego las zonas por nombre.
        return [...byZone.entries()].sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b, 'es')));
    }, [live.tables]);

    if (!activeLocation) return null;
    const location = activeLocation;
    const canManage = can('location:manage');
    const canOperate = can('orders:write');
    const hasTables = location.settings.capabilities.hasTables;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const selected = live.tables.find((table) => table.id === selectedId) ?? null;
    const counts = {
        free: live.tables.filter((table) => table.state === 'free').length,
        new_order: live.tables.filter((table) => table.state === 'new_order').length,
        ready: live.tables.filter((table) => table.state === 'ready').length,
        to_collect: live.tables.filter((table) => table.state === 'to_collect').length,
    };
    const settles = location.flags.settlement;
    const openTotal = live.tables.reduce((sum, table) => sum + (settles ? table.unpaidTotalMinor : table.openTotalMinor), 0);

    async function enableTables() {
        if (enabling) return;
        setEnabling(true);
        const result = await restoApi.setCapability(location.id, { expectedVersion: location.version, capability: 'hasTables', enabled: true }, createIdempotencyKey('enable-tables'));
        setEnabling(false);
        if (!result.ok) {
            toast(result.error.message, 'error');
            return;
        }
        upsertLocation(result.data);
        toast('Atención en mesa activada. Los QR ya reciben pedidos.', 'success');
    }

    const header = (
        <RestoPageHeader
            title="Mesas"
            actions={(
                <>
                    <LiveIndicator />
                    {live.tables.length > 0 ? (
                        <Link href="/panel/mesas/imprimir" className="rp-ghost-link">
                            <IconPrinter size={16} stroke={1.8} /> Imprimir QR
                        </Link>
                    ) : null}
                    {canManage && live.tables.length > 0 ? (
                        <PanelButton variant="primary" className="h-11 px-4" onClick={() => setAdding(true)}>
                            <IconPlus size={18} /> Agregar mesas
                        </PanelButton>
                    ) : null}
                </>
            )}
        />
    );

    if (live.status === 'loading') {
        return (
            <PanelPageFrame>
                {header}
                <div className="mt-8" role="status" aria-live="polite"><span className="sr-only">Cargando mesas…</span><SkeletonList /></div>
            </PanelPageFrame>
        );
    }

    if (live.status === 'error') {
        return (
            <PanelPageFrame>
                {header}
                <PanelNotice tone="error" className="mt-8">{live.error?.message ?? 'No pudimos cargar las mesas.'}</PanelNotice>
                <PanelButton className="mt-4" variant="secondary" onClick={() => void live.refresh()}>Reintentar</PanelButton>
            </PanelPageFrame>
        );
    }

    return (
        <PanelPageFrame>
            {header}

            {!hasTables ? (
                <div className="rp-surface rp-setup-hero mt-8 flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="font-semibold">La atención en mesa está apagada</p>
                        <p className="text-sm text-fg-secondary">Mientras esté apagada, los QR de las mesas muestran que no están activos.</p>
                    </div>
                    {canManage ? (
                        <PanelButton variant="primary" className="h-11 shrink-0 px-5" loading={enabling} onClick={() => void enableTables()}>
                            Activar atención en mesa
                        </PanelButton>
                    ) : null}
                </div>
            ) : null}

            {live.tables.length === 0 ? (
                <div className="rp-surface mt-8 overflow-hidden">
                    <div className="rp-empty-hero">
                        <PanelEmptyState
                            illustration={<span className="rp-empty-icon"><IconArmchair size={28} stroke={1.6} /></span>}
                            title="Arma tu salón"
                            description="Crea tus mesas en segundos. Cada una recibe un QR para imprimir y pegar en la mesa."
                            action={canManage ? (
                                <PanelButton variant="primary" className="h-11 px-5" onClick={() => setAdding(true)}>
                                    <IconPlus size={18} /> Crear mesas
                                </PanelButton>
                            ) : undefined}
                        />
                    </div>
                </div>
            ) : (
                <>
                    <p className="rn-summary mt-6">
                        <span><strong>{live.tables.length - counts.free}</strong> de {live.tables.length} ocupadas</span>
                        {counts.new_order > 0 ? <span data-tone="accent"><strong>{counts.new_order}</strong> con pedido nuevo</span> : null}
                        {counts.ready > 0 ? <span data-tone="success"><strong>{counts.ready}</strong> con platos listos</span> : null}
                        <span><strong>{money(openTotal)}</strong> {settles ? 'por cobrar' : 'en pedidos abiertos'}</span>
                    </p>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                        <div className="ro-segment" role="tablist" aria-label="Cómo ver las mesas">
                            <button type="button" role="tab" aria-selected={!plan} onClick={() => show(false)}>Lista</button>
                            <button type="button" role="tab" aria-selected={plan} onClick={() => show(true)}>Plano</button>
                        </div>
                        {plan && canManage && !editing ? <PanelButton variant="secondary" className="h-10 px-4" onClick={() => setEditing(true)}><IconEdit size={16} stroke={1.8} /> Editar plano</PanelButton> : null}
                    </div>

                    {plan ? (
                        <div className="mt-5">
                            <FloorPlan
                                key={location.id}
                                locationId={location.id}
                                zones={zones}
                                calls={live.calls}
                                now={now}
                                money={(table) => (table.state === 'paid' ? 'Pagado' : money(settles ? table.unpaidTotalMinor : table.openTotalMinor))}
                                editing={editing}
                                onSelect={setSelectedId}
                                onCancel={() => setEditing(false)}
                                onSaved={(tables) => {
                                    tables.forEach(live.upsertTable);
                                    toast('Plano guardado.', 'success');
                                }}
                            />
                        </div>
                    ) : <div className="mt-6 grid gap-8">
                        {zones.map(([zone, tables]) => (
                            <section key={zone || 'sin-zona'} aria-label={zone || 'Mesas'}>
                                {zones.length > 1 || zone ? (
                                    <h2 className="mb-3 flex items-baseline gap-2 font-display text-lg font-semibold tracking-tight">
                                        {zone || 'Sin zona'}
                                        <span className="text-sm font-normal tabular-nums text-fg-muted">{tables.length}</span>
                                    </h2>
                                ) : null}
                                <ul className="ro-floor">
                                    {tables.map((table) => (
                                        <li key={table.id}>
                                            <button type="button" className="ro-table" data-state={table.state} onClick={() => setSelectedId(table.id)}>
                                                <span className="flex items-start justify-between gap-2">
                                                    <span className="ro-table-name">{table.name}</span>
                                                    {table.state === 'new_order' ? <span className="ro-pulse mt-1.5" aria-hidden /> : null}
                                                </span>
                                                <span className="flex flex-wrap items-center gap-1.5">
                                                    <span className="ro-table-state" data-state={table.state}>{TABLE_STATE_LABEL[table.state]}</span>
                                                    {live.calls.some((call) => call.tableId === table.id) ? <span className="ro-call"><IconBellRinging size={13} stroke={2} aria-hidden /> {live.calls.some((call) => call.tableId === table.id && call.kind === 'bill') ? 'Pide la cuenta' : 'Llama'}</span> : null}
                                                </span>
                                                <span className="mt-auto flex items-center justify-between gap-2 pt-4 text-[13px] text-fg-muted">
                                                    {table.state === 'free' ? (
                                                        <span className="inline-flex items-center gap-1">
                                                            {table.nextReservation ? <><IconCalendarEvent size={14} stroke={1.8} aria-hidden /> <span className="truncate">{clockLabel(table.nextReservation.startsAt, location.timezone)} · {table.nextReservation.name}</span></> : table.capacity ? <><IconUsers size={14} stroke={1.8} /> {table.capacity}</> : 'Sin pedidos'}
                                                        </span>
                                                    ) : (
                                                        <>
                                                            <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
                                                                <IconClock size={14} stroke={1.8} />
                                                                {table.openSince ? shortElapsedLabel(table.openSince, now) : ''}
                                                            </span>
                                                            <span className="font-semibold tabular-nums text-fg">{settles && table.state !== 'paid' && table.unpaidTotalMinor === 0 && table.openTotalMinor > 0 ? 'Pagado' : money(settles && table.state !== 'paid' ? table.unpaidTotalMinor : table.openTotalMinor)}</span>
                                                        </>
                                                    )}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>}
                </>
            )}

            <AddTablesModal
                open={adding}
                locationId={location.id}
                suggestedFrom={nextTableNumber(live.tables)}
                onClose={() => setAdding(false)}
                onCreated={(tables) => {
                    tables.forEach(live.upsertTable);
                    setAdding(false);
                    toast(tables.length === 1 ? `${tables[0].name} lista con su QR.` : `${tables.length} mesas listas con su QR.`, 'success');
                }}
            />

            <TableDetailModal
                table={selected}
                calls={selected ? live.calls.filter((call) => call.tableId === selected.id) : []}
                onAttend={(tableId) => void live.attendCalls(tableId)}
                tables={live.tables}
                orders={selected ? live.orders.filter((order) => order.table?.id === selected.id && isOpenOrder(order)) : []}
                location={location}
                canCharge={settles && can('payments:capture')}
                canManage={canManage}
                canOperate={canOperate}
                onClose={() => setSelectedId(null)}
                onTableChanged={live.upsertTable}
                onTableRemoved={(tableId) => {
                    live.removeTable(tableId);
                    setSelectedId(null);
                }}
                onOrdersChanged={() => void live.refresh()}
            />
        </PanelPageFrame>
    );
}

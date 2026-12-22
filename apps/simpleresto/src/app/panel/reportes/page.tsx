'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowDownRight, IconArrowUpRight, IconChartBar, IconClock, IconListDetails, IconReceipt, IconWallet } from '@tabler/icons-react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelButton, PanelEmptyState, PanelNotice, PanelPageFrame, PanelSegmentedToggle, SkeletonCard } from '@simple/ui/panel';
import { useOptionalLiveOrders } from '@/components/live-orders-context';
import { AskView } from '@/components/reports/ask-view';
import { ProductAdviceView } from '@/components/reports/product-advice';
import { RankedBars } from '@/components/reports/ranked-bars';
import { SalesChart } from '@/components/reports/sales-chart';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';
import { StatTile } from '@/components/ui/stat-tile';
import { restoReportsApi, type RestoPaymentMethod, type RestoSalesReport } from '@/lib/resto-api';

type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'custom';
type Range = { from: string; to: string };

const PRESETS: Array<{ key: Preset; label: string }> = [
    { key: 'today', label: 'Hoy' },
    { key: 'yesterday', label: 'Ayer' },
    { key: 'week', label: '7 días' },
    { key: 'month', label: '30 días' },
    { key: 'custom', label: 'Fechas' },
];
const METHOD_LABEL: Record<RestoPaymentMethod, string> = { cash: 'Efectivo', card_manual: 'Tarjeta', mercadopago: 'Mercado Pago', other: 'Otro medio', gift_card: 'Tarjeta de regalo', platform: 'Apps de delivery' };
const CHANNEL_LABEL: Record<string, string> = { table: 'En mesa', counter: 'En el local', takeaway: 'Para llevar', delivery: 'Delivery' };

const localToday = (timezone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 24 * 60 * 60_000).toISOString().slice(0, 10);

function presetRange(preset: Exclude<Preset, 'custom'>, timezone: string): Range {
    const today = localToday(timezone);
    if (preset === 'today') return { from: today, to: today };
    if (preset === 'yesterday') return { from: addDays(today, -1), to: addDays(today, -1) };
    return { from: addDays(today, preset === 'week' ? -6 : -29), to: today };
}

function rangeLabel({ from, to }: Range): string {
    const format = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
    const start = format.format(new Date(from));
    return from === to ? start : `${start} al ${format.format(new Date(to))}`;
}

function durationLabel(seconds: number): string {
    const minutes = Math.round(seconds / 60);
    if (minutes < 1) return '< 1 min';
    return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export default function ReportesPage() {
    const { activeLocation, can } = useResto();
    const revision = useOptionalLiveOrders()?.revision ?? 0;
    const [view, setView] = useState<'sales' | 'products' | 'ask'>('sales');
    const [preset, setPreset] = useState<Preset>('today');
    const [custom, setCustom] = useState<Range | null>(null);
    const [loaded, setLoaded] = useState<{ key: string; report: RestoSalesReport } | null>(null);
    const [error, setError] = useState<string | null>(null);

    const locationId = activeLocation?.id ?? null;
    const timezone = activeLocation?.timezone ?? 'UTC';
    const allowed = can('sales:read');
    const range = preset === 'custom' ? custom ?? presetRange('week', timezone) : presetRange(preset, timezone);
    const { from, to } = range;
    const invalid = !from || !to || from > to;
    const key = `${locationId}:${from}:${to}`;

    const load = useCallback(async (isCurrent: () => boolean = () => true) => {
        if (!locationId || !allowed || invalid) return;
        const result = await restoReportsApi.sales(locationId, { from, to });
        if (!isCurrent()) return;
        setError(result.ok ? null : result.error.message);
        if (result.ok) setLoaded({ key: `${locationId}:${from}:${to}`, report: result.data });
    }, [allowed, from, invalid, locationId, to]);

    // Cada venta nueva actualiza el reporte.
    useEffect(() => {
        let current = true;
        void load(() => current);
        return () => {
            current = false;
        };
    }, [load, revision]);

    if (!activeLocation) return null;
    if (!allowed) {
        return (
            <PanelPageFrame>
                <RestoPageHeader eyebrow={<>Reportes · {activeLocation.name}</>} title="Reportes" />
                <PanelNotice tone="info" className="mt-6">Solo el dueño o un administrador puede ver las ventas del local.</PanelNotice>
            </PanelPageFrame>
        );
    }

    const report = loaded?.key === key ? loaded.report : null;
    const changeCustom = (patch: Partial<Range>) => setCustom({ ...range, ...patch });

    return (
        <PanelPageFrame>
            <RestoPageHeader
                eyebrow={<>Reportes · {activeLocation.name}</>}
                title="Reportes"
                description={view === 'products' ? 'Qué destacar, ajustar o retirar de tu carta.' : view === 'ask' ? 'Respuestas a partir de los datos de tu local.' : invalid ? 'Elige las fechas del reporte.' : <>Cómo le fue a tu local: {rangeLabel(range)}.</>}
                actions={view !== 'sales' ? undefined : <PanelSegmentedToggle items={PRESETS} activeKey={preset} size="md" onChange={(next) => {
                    if (next === 'custom') setCustom(range);
                    setError(null);
                    setPreset(next as Preset);
                }} />}
            />

            <div className="mt-6 overflow-x-auto"><div className="ro-segment" role="tablist" aria-label="Reportes">
                {([['sales', 'Ventas'], ['products', 'Platos'], ...(activeLocation.flags.ai ? [['ask', 'Preguntar']] : [])] as Array<[typeof view, string]>).map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)}>{label}</button>)}
            </div></div>

            {view === 'products' ? <ProductAdviceView key={activeLocation.id} location={activeLocation} /> : view === 'ask' ? <AskView key={activeLocation.id} location={activeLocation} /> : <>
            {preset === 'custom' ? (
                <div className="mt-5 flex flex-wrap items-end gap-3">
                    <label className="grid gap-1.5 text-[13px] font-medium text-fg-secondary">Desde<input type="date" className="form-input h-11" value={from} max={to || undefined} onChange={(event) => changeCustom({ from: event.target.value })} /></label>
                    <label className="grid gap-1.5 text-[13px] font-medium text-fg-secondary">Hasta<input type="date" className="form-input h-11" value={to} min={from || undefined} max={localToday(timezone)} onChange={(event) => changeCustom({ to: event.target.value })} /></label>
                    {invalid ? <p className="pb-3 text-sm text-(--color-error)">La fecha inicial debe ser anterior a la final.</p> : null}
                </div>
            ) : null}

            {error ? (
                <div className="mt-6 grid justify-items-start gap-3">
                    <PanelNotice tone="error">{error}</PanelNotice>
                    <PanelButton variant="secondary" onClick={() => void load()}>Reintentar</PanelButton>
                </div>
            ) : report ? <ReportBody report={report} /> : invalid ? null : (
                <div className="mt-8 grid gap-4" role="status"><span className="sr-only">Cargando el reporte…</span><SkeletonCard /><SkeletonCard /></div>
            )}
            </>}
        </PanelPageFrame>
    );
}

function ReportBody({ report }: { report: RestoSalesReport }) {
    const { sales, orders, preparation } = report;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: report.currency as CurrencyCode });
    const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
    const hasSales = sales.paymentCount > 0;

    return (
        <>
            <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Ventas" value={<span className="rr-figure">{money(sales.totalMinor)}</span>} hint={<Delta report={report} />} icon={<IconWallet size={16} stroke={2} />} tone="accent" />
                <StatTile label="Promedio por cobro" value={<span className="rr-figure">{sales.averageMinor === null ? '–' : money(sales.averageMinor)}</span>} hint={plural(sales.paymentCount, 'cobro', 'cobros')} icon={<IconReceipt size={16} stroke={2} />} />
                <StatTile label="Pedidos recibidos" value={<span className="rr-figure">{orders.received}</span>} hint={orders.cancelled ? plural(orders.cancelled, 'anulado', 'anulados') : 'Ninguno anulado'} icon={<IconListDetails size={16} stroke={2} />} />
                <StatTile
                    label="Preparación promedio"
                    value={<span className="rr-figure">{preparation.averageSeconds === null ? '–' : durationLabel(preparation.averageSeconds)}</span>}
                    hint={preparation.orderCount ? `De tomado a listo, en ${plural(preparation.orderCount, 'pedido', 'pedidos')}` : 'Se mide de tomado a listo'}
                    icon={<IconClock size={16} stroke={2} />}
                />
            </div>

            {hasSales ? (
                <>
                    <div className="mt-6"><SalesChart key={`${report.range.from}:${report.range.to}`} report={report} /></div>
                    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                        <section className="rp-surface p-5 sm:p-6">
                            <h2 className="text-base font-semibold tracking-tight">Lo más vendido</h2>
                            <p className="mb-5 mt-1 text-sm text-fg-secondary">Por unidades, en pedidos pagados.</p>
                            {report.topProducts.length ? (
                                <RankedBars items={report.topProducts.map((product, index) => ({
                                    key: `${index}-${product.name}`,
                                    label: product.name,
                                    amount: product.quantity,
                                    hint: money(product.totalMinor),
                                    value: plural(product.quantity, 'unidad', 'unidades'),
                                }))} />
                            ) : <p className="text-sm text-fg-muted">No hay pedidos pagados en este período.</p>}
                        </section>
                        <div className="grid gap-6">
                            <section className="rp-surface p-5 sm:p-6">
                                <h2 className="mb-5 text-base font-semibold tracking-tight">Cómo te pagaron</h2>
                                <RankedBars of={sales.totalMinor} items={report.byMethod.map((row) => ({ key: row.method, label: METHOD_LABEL[row.method], amount: row.totalMinor, value: money(row.totalMinor) }))} />
                            </section>
                            <section className="rp-surface p-5 sm:p-6">
                                <h2 className="mb-5 text-base font-semibold tracking-tight">Dónde vendiste</h2>
                                <RankedBars of={sales.totalMinor} items={report.byChannel.map((row) => ({ key: row.channel, label: CHANNEL_LABEL[row.channel] ?? row.channel, amount: row.totalMinor, hint: plural(row.count, 'pedido', 'pedidos'), value: money(row.totalMinor) }))} />
                                {report.tipsMinor > 0 ? <p className="mt-4 text-[13px] text-fg-muted">Aparte de la venta, recibieron {money(report.tipsMinor)} en propinas.</p> : null}
                                {sales.discountMinor > 0 ? <p className="mt-4 text-[13px] text-fg-muted">Diste {money(sales.discountMinor)} en descuentos y cortesías.</p> : null}
                                {sales.deliveryFeeMinor > 0 ? <p className="mt-4 text-[13px] text-fg-muted">Incluye {money(sales.deliveryFeeMinor)} cobrados por despacho.</p> : null}
                            </section>
                        </div>
                    </div>
                </>
            ) : (
                <PanelEmptyState
                    className="mt-6"
                    illustration={<IconChartBar size={28} stroke={1.6} />}
                    title="Sin ventas en este período"
                    description="Aquí verás tus ventas, lo más vendido y los medios de pago apenas cobres en la caja."
                    action={<Link href="/panel/caja" className="rp-ghost-link">Ir a la caja</Link>}
                />
            )}
            <p className="mt-6 text-[13px] text-fg-muted">Cuenta los cobros vigentes, no los anulados. Los días van de medianoche a medianoche. No reemplaza tu contabilidad ni tus boletas.</p>
        </>
    );
}

function Delta({ report: { sales, previous, range } }: { report: RestoSalesReport }) {
    const reference = range.days === 1 ? (previous.partial ? 'ayer a esta hora' : 'el día anterior') : `los ${range.days} días previos`;
    if (previous.totalMinor === 0) return <>Sin ventas {range.days === 1 ? '' : 'en '}{reference}</>;
    const change = Math.round(((sales.totalMinor - previous.totalMinor) / previous.totalMinor) * 100);
    if (change === 0) return <>Igual que {reference}</>;
    const Icon = change > 0 ? IconArrowUpRight : IconArrowDownRight;
    return (
        <>
            <span className="rr-delta" data-direction={change > 0 ? 'up' : 'down'}><Icon size={13} stroke={2.4} aria-hidden />{Math.abs(change)}% {change > 0 ? 'más' : 'menos'}</span>{' '}
            que {reference}
        </>
    );
}

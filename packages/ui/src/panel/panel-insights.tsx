'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { comparedRange, comparedTo, countOf, INSIGHT_PERIOD_TABS, insightColumns, insightStep, type InsightPeriod, type InsightRank } from '@simple/utils';
import { SimpleLoading, SimpleTabs } from '../layout/index.js';
import { PanelButton } from './panel-button';
import { PanelCard } from './panel-card';
import { PanelEmptyState, PanelPageHeader } from './panel-display';
import { PanelFiguresCard, PanelSignalCard, type PanelFigureLink } from './panel-home.js';
import { PanelBarsCard, PanelColumns, PanelColumnsCard, PanelTrend } from './panel-numbers.js';

type Numbers = Record<string, number>;
/** Lo mínimo que comparten las estadísticas de todas las apps. */
type Insights = { period: InsightPeriod; previousStart: string; totals: Numbers; previous: Numbers; series: Array<{ key: string; label: string; current: boolean }> };

/** Un número del negocio: cómo se llama y cómo se escribe. */
export type InsightMetric<T> = {
    key: keyof T & string;
    label: string;
    /** Lo dice en grande, en Estadísticas: «Ganaste». Sin esto, se usa `label`. */
    title?: string;
    /** Para montos. Sin esto es una cantidad y se compara por diferencia. */
    money?: (amount: number) => string;
    /** Cómo se cuenta: «cita», «citas». Solo hace falta si puede ser el principal. */
    unit?: readonly [one: string, many: string];
    /** Puede ser el número principal; manda el primero que tenga algo. */
    lead?: boolean;
    /** Un promedio o un porcentaje: en 0 no hay nada que decir. */
    dashAtZero?: boolean;
    href?: string;
    /** Lo que va debajo en Estadísticas, en vez de la comparación. */
    detail?: ReactNode;
};

const has = <T extends Numbers>(totals: T, metric: InsightMetric<T>) => (totals[metric.key] ?? 0) > 0;

/** El que va en grande: un $0 no cuenta cómo va el mes si ya hubo movimiento. */
function leadOf<T extends Numbers>(metrics: InsightMetric<T>[], totals: T | undefined): InsightMetric<T> {
    const leads = metrics.filter((metric) => metric.lead);
    return (totals && leads.find((metric) => has(totals, metric))) ?? leads[0] ?? metrics[0]!;
}

function written<T extends Numbers>(metric: InsightMetric<T>, totals: T | undefined): string {
    const value = totals?.[metric.key];
    if (value === undefined || (value === 0 && metric.dashAtZero)) return '–';
    return metric.money ? metric.money(value) : value.toLocaleString('es-CL');
}

function Trend<T extends Numbers>({ metric, data, than }: { metric: InsightMetric<T>; data: { totals: T; previous: T }; than?: string }) {
    if (metric.dashAtZero && !has(data.totals, metric)) return null;
    return <PanelTrend current={data.totals[metric.key]!} previous={data.previous[metric.key] ?? 0} than={than} count={!metric.money} />;
}

function columnsOf<T extends Numbers>(metric: InsightMetric<T>, series: Insights['series']) {
    const [one, many] = metric.unit ?? [metric.label.toLowerCase(), metric.label.toLowerCase()];
    return insightColumns(series, (row) => Number((row as unknown as Numbers)[metric.key] ?? 0), metric.money ?? ((amount) => countOf(amount, one, many)));
}

/** «Este mes» en Inicio: el número que importa, cómo va frente al mes anterior, sus semanas y cuatro datos. */
export function PanelMonthCard<T extends Numbers>({ month, metrics, statsHref, links, children }: {
    /** Sin datos todavía, los números quedan en «–». */
    month: (Omit<Insights, 'totals' | 'previous'> & { totals: T; previous: T }) | null | undefined;
    metrics: InsightMetric<T>[];
    statsHref?: string;
    links?: PanelFigureLink[];
    children?: ReactNode;
}) {
    const lead = leadOf(metrics, month?.totals);
    const columns = month ? columnsOf(lead, month.series) : [];
    return (
        <PanelFiguresCard
            title="Este mes"
            link={statsHref ? { href: statsHref, label: 'Estadísticas' } : undefined}
            lead={{
                label: lead.label,
                href: lead.href,
                value: written(lead, month?.totals),
                detail: month ? <Trend metric={lead} data={month} than={comparedTo(month)} /> : null,
                chart: columns.some((column) => column.amount > 0) ? <PanelColumns items={columns} compact /> : null,
            }}
            figures={metrics.filter((metric) => metric !== lead).slice(0, 4).map((metric) => ({ label: metric.label, href: metric.href, value: written(metric, month?.totals) }))}
            links={links}
        >
            {children}
        </PanelFiguresCard>
    );
}

/** El detalle de un período: el principal en color, sus barras y todos los números comparados. Debajo, los desgloses de cada app. */
export function PanelInsightsView<T extends Numbers>({ data, metrics, action, busy = false, children }: {
    data: Omit<Insights, 'totals' | 'previous'> & { totals: T; previous: T };
    metrics: InsightMetric<T>[];
    /** A dónde lleva el bloque de color, según cuál sea el número principal. */
    action?: (lead: keyof T & string) => { label: string; href: string } | undefined;
    busy?: boolean;
    children?: ReactNode;
}) {
    const lead = leadOf(metrics, data.totals);
    const rest = metrics.filter((metric) => metric !== lead).slice(0, 6);
    return (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-busy={busy}>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
                <div className="grid min-w-0"><PanelSignalCard title={lead.title ?? lead.label} value={written(lead, data.totals)} detail={<Trend metric={lead} data={data} than={comparedTo(data)} />} action={action?.(lead.key)} /></div>
                <div className="grid min-w-0 lg:col-span-2"><PanelColumnsCard title={`${lead.label} ${insightStep(data.period)}`} empty="Aún no hay movimiento en este período." items={columnsOf(lead, data.series)} /></div>
            </div>
            <PanelFiguresCard
                wide
                title="En detalle"
                detail={comparedRange(data)}
                figures={rest.map((metric) => ({ label: metric.label, value: written(metric, data.totals), detail: metric.detail === undefined ? <Trend metric={metric} data={data} /> : metric.detail }))}
            />
            {children ? <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-2 lg:[&>:last-child:nth-child(odd)]:col-span-2">{children}</div> : null}
        </div>
    );
}

/** Un desglose con barras. Con montos ordena por dinero; sin ellos, por cantidad. Vacío, no sale. */
export function PanelRankCard({ title, items, money, unit }: { title: string; items: InsightRank[]; money?: (amount: number) => string; unit: readonly [one: string, many: string] }) {
    if (items.length === 0) return null;
    const byMoney = Boolean(money) && items.some((item) => item.amount > 0);
    const times = (item: InsightRank) => countOf(item.count, ...unit);
    return (
        <PanelBarsCard
            title={title}
            items={items.map((item) => (byMoney && money
                ? { key: item.key, label: item.label, hint: item.count > 0 ? times(item) : null, value: money(item.amount), amount: item.amount }
                : { key: item.key, label: item.label, value: times(item), amount: item.count }))}
        />
    );
}

/** La página de Estadísticas: elegir el período, cargar, avisar si falla y decir qué falta si no hay nada. */
export function PanelInsightsPage<T>({ load, isEmpty, empty, emptyAction, filters, actions, children }: {
    /** Devuelve `null` si no se pudo. Debe ser estable: con `useCallback` si depende de algo. */
    load: (period: InsightPeriod) => Promise<T | null>;
    isEmpty: (data: T) => boolean;
    /** Cuándo aparecerán los números. */
    empty: string;
    emptyAction?: ReactNode;
    /** Otro filtro, junto al período. */
    filters?: ReactNode;
    actions?: ReactNode;
    children: (data: T, busy: boolean) => ReactNode;
}) {
    const [period, setPeriod] = useState<InsightPeriod>('month');
    const [data, setData] = useState<T | null>(null);
    const [loading, setLoading] = useState(true);
    // Al cambiar de período queda a la vista el anterior; si responden cruzados, manda el último pedido.
    const turn = useRef(0);
    const refresh = useCallback(async () => {
        const mine = ++turn.current;
        setLoading(true);
        const next = await load(period).catch(() => null);
        if (turn.current !== mine) return;
        setData(next);
        setLoading(false);
    }, [load, period]);
    useEffect(() => { void refresh(); }, [refresh]);

    return (
        <div className="min-w-0">
            <PanelPageHeader
                title="Estadísticas"
                filters={<>{filters}<SimpleTabs items={INSIGHT_PERIOD_TABS} value={period} onChange={setPeriod} label="Período" filter /></>}
                actions={actions}
            />
            {data ? (
                isEmpty(data) ? <PanelCard><PanelEmptyState title="Sin movimiento en este período" description={empty} action={emptyAction} /></PanelCard> : children(data, loading)
            ) : loading ? (
                <div className="flex justify-center py-16"><SimpleLoading label="Cargando tus estadísticas" /></div>
            ) : (
                <PanelCard><PanelEmptyState title="No pudimos cargar tus estadísticas" description="Revisa tu conexión e inténtalo de nuevo." action={<PanelButton variant="secondary" onClick={() => void refresh()}>Reintentar</PanelButton>} /></PanelCard>
            )}
        </div>
    );
}

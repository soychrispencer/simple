import Link from 'next/link';
import { IconCash, IconCheck, IconPackage, type Icon } from '@tabler/icons-react';
import { SimpleTaskList } from '@simple/ui/layout';
import { PanelFiguresCard, PanelMonthCard, type InsightMetric } from '@simple/ui/panel';
import { convertFansAmount, formatFansMoney, type FansCurrencyCode, type FansInsights } from '@/lib/fans-api';
import type { CreatorToday, CreatorTodayItem } from '@/lib/creator-today';

const ICON: Record<CreatorTodayItem['kind'], Icon> = { setup: IconCheck, payments: IconCash, orders: IconPackage };

/** Pendientes del creador, junto a su inicio: antes había que ir a buscarlos a Estadísticas. */
export function CreatorPending({ today }: { today: CreatorToday }) {
    return <SimpleTaskList title="Pendientes" limit={3} tasks={today.pending.map((item) => ({ ...item, icon: ICON[item.kind] }))} LinkComponent={Link} />;
}

/** Cómo se cuenta un mes, en Inicio y en Estadísticas. */
export function creatorMetrics(from: FansCurrencyCode, to: FansCurrencyCode): InsightMetric<FansInsights['totals']>[] {
    const money = (amount: number) => formatFansMoney(convertFansAmount(amount, from, to), to);
    return [
        { key: 'earned', label: 'Ganado', title: 'Ganaste', money, lead: true },
        { key: 'newSubscribers', label: 'Suscriptores nuevos', unit: ['suscriptor', 'suscriptores'], lead: true },
        { key: 'sales', label: 'Ventas', unit: ['venta', 'ventas'], lead: true },
        { key: 'averageSale', label: 'Promedio por venta', money, dashAtZero: true },
        { key: 'newBuyers', label: 'Compradores nuevos' },
        { key: 'lostSubscribers', label: 'Suscripciones vencidas' },
    ];
}

export function CreatorMonth({ today, currency }: { today: CreatorToday; currency: FansCurrencyCode }) {
    return today.month
        ? <PanelMonthCard month={today.month.data} statsHref="/studio?tab=metrics" metrics={creatorMetrics(today.month.currency, currency)} />
        : <PanelFiguresCard title="Tu página" link={{ href: '/studio?tab=metrics', label: 'Estadísticas' }} figures={[{ label: today.subscribers === 1 ? 'Suscriptor' : 'Suscriptores', value: today.subscribers.toLocaleString('es-CL') }]} />;
}

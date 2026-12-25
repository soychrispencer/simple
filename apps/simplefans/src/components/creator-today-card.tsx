import Link from 'next/link';
import { IconCash, IconCheck, IconPackage, type Icon } from '@tabler/icons-react';
import { SimpleTaskList } from '@simple/ui/layout';
import { PanelFiguresCard } from '@simple/ui/panel';
import { convertFansAmount, formatFansMoney, type FansCurrencyCode } from '@/lib/fans-api';
import type { CreatorToday, CreatorTodayItem } from '@/lib/creator-today';

const ICON: Record<CreatorTodayItem['kind'], Icon> = { setup: IconCheck, payments: IconCash, orders: IconPackage };

/** Pendientes del creador, junto a su inicio: antes había que ir a buscarlos a Estadísticas. */
export function CreatorPending({ today }: { today: CreatorToday }) {
    return <SimpleTaskList title="Pendientes" limit={3} tasks={today.pending.map((item) => ({ ...item, icon: ICON[item.kind] }))} LinkComponent={Link} />;
}

export function CreatorMonth({ today, currency }: { today: CreatorToday; currency: FansCurrencyCode }) {
    const { monthSales } = today;
    return (
        <PanelFiguresCard
            title="Este mes"
            link={{ href: '/studio?tab=metrics', label: 'Estadísticas' }}
            figures={[
                ...(monthSales ? [{ label: 'Ganado', value: formatFansMoney(convertFansAmount(monthSales.amount, monthSales.currency, currency), currency) }] : []),
                { label: today.subscribers === 1 ? 'Suscriptor' : 'Suscriptores', value: today.subscribers.toLocaleString('es-CL') },
            ]}
        />
    );
}

import type { ReactNode } from 'react';
import { PanelFiguresCard } from '@simple/ui/panel';
import { formatClp } from '@simple/utils';
import type { AgendaStats } from '@/lib/agenda-api';

function trendText(current: number, previous: number): string | null {
    if (previous === 0) return null;
    const pct = Math.round(((current - previous) / previous) * 100);
    if (pct === 0) return 'Igual que el mes pasado';
    return `${Math.abs(pct)}% ${pct > 0 ? 'más' : 'menos'} que el mes pasado`;
}

type Props = {
    stats: AgendaStats | null;
    amountDue: number | null;
    /** Lo que falta por cobrar ya es el bloque de color: aquí no se repite. */
    hideAmountDue: boolean;
    loading: boolean;
    hasProAccess: boolean;
    clientsLabel: string;
    /** La meta del mes, dentro de la misma tarjeta. */
    children: ReactNode;
};

/** El mes en una tarjeta: los números y la meta. Los ingresos son parte de Pro. */
export function HomeStats({ stats, amountDue, hideAmountDue, loading, hasProAccess, clientsLabel, children }: Props) {
    const revenue = stats?.thisMonthRevenue ?? 0;
    const trend = trendText(revenue, stats?.lastMonthRevenue ?? 0);
    const figures = [
        ...(hasProAccess ? [{ href: '/panel/cobros/pagados', label: 'Ganado', value: formatClp(revenue) }] : []),
        ...(hasProAccess && !hideAmountDue ? [{ href: '/panel/cobros', label: 'Por cobrar', value: amountDue === null ? '–' : formatClp(amountDue) }] : []),
        { href: '/panel/agenda', label: 'Citas', value: String(stats?.thisMonthAppointments ?? 0) },
        { href: '/panel/clientes', label: clientsLabel, value: String(stats?.activeClients ?? 0) },
    ];

    return (
        <PanelFiguresCard title="Este mes" link={{ href: '/panel/analytics', label: 'Estadísticas' }} figures={figures.map((figure) => (loading ? { ...figure, value: '–' } : figure))}>
            {hasProAccess && !loading && trend ? <p className="text-sm text-(--fg-muted)">{trend}</p> : null}
            {children}
        </PanelFiguresCard>
    );
}

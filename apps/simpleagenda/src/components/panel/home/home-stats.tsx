import type { ReactNode } from 'react';
import Link from 'next/link';
import { PanelMonthCard } from '@simple/ui/panel';
import { formatClp } from '@simple/utils';
import type { AgendaStats } from '@/lib/agenda-api';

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

/** El mes en una tarjeta, con lo que falta por cobrar y la meta. Los montos son parte de Pro. */
export function HomeStats({ stats, amountDue, hideAmountDue, loading, hasProAccess, clientsLabel, children }: Props) {
    return (
        <PanelMonthCard
            month={loading ? null : stats?.month}
            statsHref="/panel/analytics"
            metrics={[
                ...(hasProAccess ? [{ key: 'revenue' as const, label: 'Ganado', money: formatClp, lead: true, href: '/panel/cobros/pagados' }] : []),
                { key: 'attended', label: 'Citas atendidas', unit: ['cita', 'citas'], lead: true, href: '/panel/agenda' },
                { key: 'newPeople', label: `${clientsLabel} nuevos`, href: '/panel/clientes' },
                { key: 'noShows', label: 'No llegaron' },
                ...(hasProAccess ? [{ key: 'averagePrice' as const, label: 'Promedio por cita', money: formatClp, dashAtZero: true }] : []),
            ]}
        >
            {hasProAccess && !hideAmountDue && (amountDue ?? 0) > 0 ? (
                <Link href="/panel/cobros" className="flex items-baseline justify-between gap-3 text-(--fg-muted)">
                    Por cobrar <span className="font-semibold text-(--fg) tabular-nums">{formatClp(amountDue ?? 0)}</span>
                </Link>
            ) : null}
            {children}
        </PanelMonthCard>
    );
}

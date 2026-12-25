import type { ReactNode } from 'react';
import Link from 'next/link';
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
        <section className="simple-card grid gap-5 p-5" aria-labelledby="home-month">
            <div className="flex items-baseline justify-between gap-3">
                <h2 id="home-month" className="text-xl font-semibold tracking-tight">Este mes</h2>
                <Link href="/panel/analytics" className="text-sm text-(--fg-muted)">Estadísticas</Link>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-5">
                {figures.map((figure, index) => (
                    <Link key={figure.href} href={figure.href} className={`simple-stat rounded-none bg-transparent p-0 ${figures.length % 2 === 1 && index === 0 ? 'col-span-2' : ''}`}>
                        {/* Al cambiar, el número nuevo entra con el movimiento común. */}
                        <span key={figure.value} className="simple-stat__value animate-slide-up">{loading ? '–' : figure.value}</span>
                        <span className="simple-stat__label">{figure.label}</span>
                    </Link>
                ))}
            </div>
            {hasProAccess && !loading && trend ? <p className="text-sm text-(--fg-muted)">{trend}</p> : null}
            {children}
        </section>
    );
}

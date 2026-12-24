import Link from 'next/link';
import { formatClp } from '@simple/utils';
import type { AgendaStats } from '@/lib/agenda-api';

function trendText(current: number, previous: number): string | null {
    if (previous === 0) return null;
    const pct = Math.round(((current - previous) / previous) * 100);
    if (pct === 0) return 'Igual que el mes pasado';
    return `${Math.abs(pct)}% ${pct > 0 ? 'más' : 'menos'} que el mes pasado`;
}

type Props = { stats: AgendaStats | null; amountDue: number | null; loading: boolean; hasProAccess: boolean; clientsLabel: string };

/** El mes en cuatro números. Los ingresos son parte de Pro. */
export function HomeStats({ stats, amountDue, loading, hasProAccess, clientsLabel }: Props) {
    const value = (text: string) => (loading ? '–' : text);
    const revenue = stats?.thisMonthRevenue ?? 0;
    const trend = trendText(revenue, stats?.lastMonthRevenue ?? 0);

    return (
        <section aria-labelledby="home-month">
            <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 id="home-month" className="text-xl font-semibold tracking-tight">Este mes</h2>
                <Link href="/panel/analytics" className="text-sm text-(--fg-muted)">Estadísticas</Link>
            </div>
            <div className="grid grid-cols-2 gap-3">
                {hasProAccess ? (
                    <>
                        <Link href="/panel/cobros/pagados" className="simple-stat">
                            <span className="simple-stat__value">{value(formatClp(revenue))}</span>
                            <span className="simple-stat__label">Ganado</span>
                        </Link>
                        <Link href="/panel/cobros" className="simple-stat">
                            <span className="simple-stat__value">{value(amountDue === null ? '–' : formatClp(amountDue))}</span>
                            <span className="simple-stat__label">Por cobrar</span>
                        </Link>
                    </>
                ) : null}
                <Link href="/panel/agenda" className="simple-stat">
                    <span className="simple-stat__value">{value(String(stats?.thisMonthAppointments ?? 0))}</span>
                    <span className="simple-stat__label">Citas</span>
                </Link>
                <Link href="/panel/clientes" className="simple-stat">
                    <span className="simple-stat__value">{value(String(stats?.activeClients ?? 0))}</span>
                    <span className="simple-stat__label">{clientsLabel}</span>
                </Link>
            </div>
            {hasProAccess && !loading && trend ? <p className="mt-3 text-sm text-(--fg-muted)">{trend}</p> : null}
        </section>
    );
}

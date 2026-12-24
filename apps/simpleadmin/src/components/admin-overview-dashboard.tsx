'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { PanelCard, PanelNotice, PanelPageHeader, PanelStatCard, PanelStatusBadge, SkeletonList } from '@simple/ui/panel';
import { fetchAdminOverview, type AdminOverviewResponse } from '@/lib/api';
import { activitySummary, primaryPlanBadge } from './users/user-domain';

export function AdminOverviewDashboard() {
    const [data, setData] = useState<AdminOverviewResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            setData(await fetchAdminOverview());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos cargar el resumen.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { void load(); }, [load]);

    return (
        <div className="simple-enter space-y-5">
            <PanelPageHeader
                title="Resumen"
                description="Las cuentas y lo que viene."
                onRefresh={() => void load()}
                refreshing={loading}
            />

            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading ? (
                <SkeletonList count={4} />
            ) : data ? (
                <div className="space-y-6">
                    <div className="grid grid-cols-2 gap-3 max-lg:[&>:last-child]:col-span-2 lg:grid-cols-5">
                        <PanelStatCard
                            label="Usuarios totales"
                            value={String(data.stats.usersTotal)}
                            meta={data.stats.usersRealActive === 1 ? '1 cuenta activa' : `${data.stats.usersRealActive} cuentas activas`}
                        />
                        <PanelStatCard
                            label="Suscripciones activas"
                            value={String(data.stats.withActiveSubscription)}
                            meta="En todas las apps"
                        />
                        <PanelStatCard
                            label="Ingreso mensual de Agenda"
                            value={`$${(data.stats.estimatedMrrNetClp ?? 0).toLocaleString('es-CL')}`}
                            meta={`${data.stats.agendaPaidBillingUnits ?? 0} de pago, más IVA`}
                        />
                        <PanelStatCard
                            label="Cuentas de Agenda"
                            value={String(data.stats.agendaProfilesTotal)}
                            meta={`${data.stats.agendaPaidTotal} de pago, ${data.stats.agendaTrialTotal} en prueba`}
                        />
                        <PanelStatCard
                            label="Publicaciones"
                            value={String(data.stats.autosListingsTotal + data.stats.propiedadesListingsTotal)}
                            meta={`${data.stats.autosListingsTotal} autos, ${data.stats.propiedadesListingsTotal} propiedades`}
                        />
                    </div>

                    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        <PanelCard size="lg" className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-xl font-semibold tracking-tight">Vencen en 14 días</h2>
                                <Link href="/cuentas/agenda" className="simple-link shrink-0">
                                    Ver perfiles
                                </Link>
                            </div>
                            {data.expiringSoon.length === 0 ? (
                                <p className="text-sm text-(--fg-muted)">Nada vence en los próximos 14 días.</p>
                            ) : (
                                <ul className="divide-y divide-(--border)">
                                    {data.expiringSoon.map((item) => (
                                        <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                                            <div className="min-w-0">
                                                <p className="truncate font-semibold">{item.name}</p>
                                                <p className="truncate text-sm text-(--fg-muted)">
                                                    {item.email}, vence {item.expiresAt ? new Date(item.expiresAt).toLocaleDateString('es-CL') : 'pronto'}
                                                </p>
                                            </div>
                                            <Link
                                                href={`/cuentas?q=${encodeURIComponent(item.email)}&user=${encodeURIComponent(item.id)}`}
                                                className="simple-chip simple-chip--soft shrink-0"
                                            >
                                                Abrir
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </PanelCard>

                        <PanelCard size="lg" className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-xl font-semibold tracking-tight">Cuentas nuevas</h2>
                                <Link href="/cuentas" className="simple-link shrink-0">
                                    Ver todos
                                </Link>
                            </div>
                            <ul className="divide-y divide-(--border)">
                                {data.recentUsers.map((user) => {
                                    const badge = primaryPlanBadge(user);
                                    return (
                                        <li key={user.id} className="flex items-center justify-between gap-3 py-2.5">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2">
                                                    <p className="truncate font-semibold">{user.name}</p>
                                                    <PanelStatusBadge label={badge.label} tone={badge.tone} size="sm" />
                                                </div>
                                                <p className="truncate text-sm text-(--fg-muted)">
                                                    {user.email}, {activitySummary(user)}
                                                </p>
                                            </div>
                                            <Link
                                                href={`/cuentas?q=${encodeURIComponent(user.email)}&user=${encodeURIComponent(user.id)}`}
                                                className="simple-chip simple-chip--soft shrink-0"
                                            >
                                                Abrir
                                            </Link>
                                        </li>
                                    );
                                })}
                            </ul>
                        </PanelCard>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

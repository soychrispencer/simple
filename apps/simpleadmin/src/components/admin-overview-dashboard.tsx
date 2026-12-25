'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { IconRefresh } from '@tabler/icons-react';
import { PanelFiguresCard, PanelHome, PanelHomeMain, PanelHomeSide, PanelNotice, PanelSignalCard, PanelStatusBadge, SkeletonList } from '@simple/ui/panel';
import { fmtTodayLabel, normalizeTimezone } from '@simple/utils';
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

    const expiring = data?.expiringSoon ?? [];
    const title = expiring.length > 0
        ? expiring.length === 1 ? '1 cuenta por vencer' : `${expiring.length} cuentas por vencer`
        : data ? 'Todo al día' : 'Resumen';

    return (
        <PanelHome
            title={title}
            description={fmtTodayLabel(normalizeTimezone(null))}
            actions={<button type="button" className="simple-round" onClick={() => void load()} disabled={loading} aria-label="Actualizar"><IconRefresh size={20} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden /></button>}
        >
            <PanelHomeMain>
                {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}
                {!data ? (loading ? <SkeletonList count={4} /> : null) : (
                    <>
                        <PanelSignalCard
                            tone="ink"
                            title="Ingreso mensual de Agenda"
                            value={`$${(data.stats.estimatedMrrNetClp ?? 0).toLocaleString('es-CL')}`}
                            detail={`${data.stats.agendaPaidBillingUnits ?? 0} de pago, más IVA`}
                            action={{ href: '/cuentas/agenda', label: 'Ver cuentas de Agenda' }}
                        />
                        {expiring.length > 0 ? (
                            <AccountList
                                title="Vencen en 14 días"
                                link={{ href: '/cuentas/agenda', label: 'Ver perfiles' }}
                                accounts={expiring.map((item) => ({ id: item.id, name: item.name, email: item.email, detail: `vence ${item.expiresAt ? new Date(item.expiresAt).toLocaleDateString('es-CL') : 'pronto'}` }))}
                            />
                        ) : null}
                        <AccountList
                            title="Cuentas nuevas"
                            link={{ href: '/cuentas', label: 'Ver todas' }}
                            accounts={data.recentUsers.map((user) => {
                                const badge = primaryPlanBadge(user);
                                return { id: user.id, name: user.name, email: user.email, detail: activitySummary(user), badge: <PanelStatusBadge label={badge.label} tone={badge.tone} size="sm" /> };
                            })}
                        />
                    </>
                )}
            </PanelHomeMain>

            <PanelHomeSide>
                {data ? (
                    <PanelFiguresCard
                        title="En total"
                        figures={[
                            { href: '/cuentas', label: 'Cuentas', value: data.stats.usersTotal, detail: data.stats.usersRealActive === 1 ? '1 activa' : `${data.stats.usersRealActive} activas` },
                            { href: '/cuentas', label: 'Suscripciones', value: data.stats.withActiveSubscription, detail: 'En todas las apps' },
                            { href: '/cuentas/agenda', label: 'Agenda', value: data.stats.agendaProfilesTotal, detail: `${data.stats.agendaPaidTotal} de pago, ${data.stats.agendaTrialTotal} en prueba` },
                            { href: '/operacion/publicaciones', label: 'Publicaciones', value: data.stats.autosListingsTotal + data.stats.propiedadesListingsTotal, detail: `${data.stats.autosListingsTotal} autos, ${data.stats.propiedadesListingsTotal} propiedades` },
                        ]}
                    />
                ) : null}
            </PanelHomeSide>
        </PanelHome>
    );
}

type AccountItem = { id: string; name: string; email: string; detail: string; badge?: ReactNode };

function AccountList({ title, link, accounts }: { title: string; link: { href: string; label: string }; accounts: AccountItem[] }) {
    return (
        <section className="simple-card px-5 pt-5 pb-2">
            <div className="mb-1 flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                <Link href={link.href} className="text-sm text-(--fg-muted)">{link.label}</Link>
            </div>
            <ul>
                {accounts.map((account) => (
                    <li key={account.id} className="simple-row">
                        <Link href={`/cuentas?q=${encodeURIComponent(account.email)}&user=${encodeURIComponent(account.id)}`} className="simple-row__main">
                            <span className="min-w-0 flex-1">
                                <span className="simple-row__title">{account.name}</span>
                                <span className="simple-row__detail">{account.email}, {account.detail}</span>
                            </span>
                            {account.badge}
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}

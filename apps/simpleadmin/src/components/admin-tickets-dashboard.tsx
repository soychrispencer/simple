'use client';

import { useCallback, useEffect, useState } from 'react';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import {
    fetchAdminTicketsOverview,
    grantAdminTicketOrganizerLicense,
    updateAdminTicketPlan,
    type AdminTicketsOverview,
} from '@/lib/api';

function formatClp(amount: number): string {
    return `$${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
}

export function AdminTicketsDashboard() {
    const [data, setData] = useState<AdminTicketsOverview | null>(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetchAdminTicketsOverview();
            setData(res);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo cargar SimpleTickets.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    async function togglePlanActive(planId: string, currentActive: boolean) {
        try {
            await updateAdminTicketPlan(planId, { isActive: !currentActive });
            setNotice('Configuración de plan actualizada.');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos actualizar el plan.');
        }
    }

    async function togglePlanHypothesis(planId: string, currentHypothesis: boolean) {
        try {
            await updateAdminTicketPlan(planId, { isHypothesis: !currentHypothesis });
            setNotice(
                currentHypothesis
                    ? 'Plan marcado como confirmado (enforcement SaaS activo si aplica a Free).'
                    : 'Plan marcado como hipótesis.',
            );
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos actualizar el plan.');
        }
    }

    async function grantPilotPro(accountId: string, displayName: string) {
        try {
            await grantAdminTicketOrganizerLicense(accountId, { planId: 'pro', durationDays: 30 });
            setNotice(`Licencia Pro piloto (30 días) otorgada a ${displayName}.`);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos otorgar la licencia piloto.');
        }
    }

    async function editPlanPrice(planId: string, currentPrice: number) {
        const input = window.prompt('Nuevo precio CLP del plan:', String(currentPrice));
        if (input === null) return;
        const parsed = Math.max(0, Math.round(Number(input)));
        if (Number.isNaN(parsed)) {
            setError('Ingresa un monto numérico válido.');
            return;
        }
        try {
            await updateAdminTicketPlan(planId, { priceClp: parsed });
            setNotice('Precio del plan actualizado.');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos actualizar el precio.');
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold">SimpleTickets — Operación y Supervisión</h1>
                    <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                        Monitoreo de organizadores, eventos, incidentes de pago/webhooks, auditoría y planes configurables (sin acceso a tokens OAuth).
                    </p>
                </div>
                <PanelButton variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
                    Actualizar
                </PanelButton>
            </div>

            {notice ? <PanelNotice tone="success">{notice}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading || !data ? (
                <div className="rounded-2xl border p-8 text-center text-sm" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                    Cargando consola SimpleTickets…
                </div>
            ) : (
                <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Organizadores</p>
                            <p className="mt-1 text-xl font-semibold">{data.metrics.organizersCount}</p>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                {data.metrics.mpConnectedCount} con Mercado Pago
                            </p>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Eventos</p>
                            <p className="mt-1 text-xl font-semibold">{data.metrics.eventsCount}</p>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                {data.metrics.publishedEventsCount} publicados/activos
                            </p>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Volumen procesado</p>
                            <p className="mt-1 text-xl font-semibold">{formatClp(data.metrics.paidGrossAmount)}</p>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                {data.metrics.paidOrdersCount} órdenes · Fee SimpleTickets: {formatClp(data.metrics.platformFeeAmount)}
                            </p>
                        </div>
                        <div className="rounded-2xl border p-4" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Incidentes / Revisión</p>
                            <p className="mt-1 text-xl font-semibold">{data.metrics.webhookIncidentsCount}</p>
                            <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                {data.metrics.pendingRefundsCount} devoluciones pendientes/revisión
                            </p>
                        </div>
                    </div>

                    {/* Incidentes operativos */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Incidentes de pagos, webhooks y devoluciones ({data.incidents.length})</h2>
                        {data.incidents.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin incidentes abiertos en SimpleTickets.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                        <tr>
                                            <th className="px-3 py-2">Origen</th>
                                            <th className="px-3 py-2">Referencia</th>
                                            <th className="px-3 py-2">Estado</th>
                                            <th className="px-3 py-2">Detalle</th>
                                            <th className="px-3 py-2">Fecha</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                                        {data.incidents.map((inc) => (
                                            <tr key={`${inc.source}-${inc.id}`}>
                                                <td className="px-3 py-2 font-medium uppercase">{inc.source}</td>
                                                <td className="px-3 py-2 font-mono">{inc.reference}</td>
                                                <td className="px-3 py-2">{inc.status}</td>
                                                <td className="px-3 py-2">{inc.detail ?? '—'}</td>
                                                <td className="px-3 py-2">{new Date(inc.createdAt).toLocaleString('es-CL')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>

                    {/* Planes configurables */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <div>
                            <h2 className="text-base font-semibold">Planes configurables SimpleTickets</h2>
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                                Límites parametrizados en base de datos para validación comercial (Free / Evento / Pro / Productora).
                            </p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {data.plans.map((plan) => (
                                <div key={plan.id} className="rounded-xl border p-3 space-y-2" style={{ borderColor: 'var(--border)' }}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-semibold text-sm">{plan.name}</span>
                                        <span className="text-[10px] uppercase px-2 py-0.5 rounded-full border" style={{ borderColor: 'var(--border)' }}>
                                            {plan.isHypothesis ? 'Hipótesis' : 'Confirmado'}
                                        </span>
                                    </div>
                                    <p className="text-base font-semibold">
                                        {formatClp(plan.priceClp)} <span className="text-xs font-normal">/ {plan.billingMode}</span>
                                    </p>
                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>
                                        Eventos activos: {plan.limits?.maxActiveEvents ?? '∞'} · Equipo: {plan.limits?.maxStaffMembers ?? '∞'}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                        <PanelButton variant="secondary" size="sm" onClick={() => void editPlanPrice(plan.id, plan.priceClp)}>
                                            Editar CLP
                                        </PanelButton>
                                        <PanelButton variant="secondary" size="sm" onClick={() => void togglePlanActive(plan.id, plan.isActive)}>
                                            {plan.isActive ? 'Activo' : 'Inactivo'}
                                        </PanelButton>
                                        <PanelButton variant="secondary" size="sm" onClick={() => void togglePlanHypothesis(plan.id, plan.isHypothesis)}>
                                            {plan.isHypothesis ? 'Confirmar' : 'A hipótesis'}
                                        </PanelButton>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </section>

                    {/* Organizadores & Eventos */}
                    <div className="grid gap-4 lg:grid-cols-2">
                        <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <h2 className="text-base font-semibold">Organizadores ({data.organizers.length})</h2>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                        <tr>
                                            <th className="px-2 py-2">Nombre</th>
                                            <th className="px-2 py-2">MP</th>
                                            <th className="px-2 py-2">Eventos</th>
                                            <th className="px-2 py-2 text-right">Ventas</th>
                                            <th className="px-2 py-2 text-right">Piloto</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                                        {data.organizers.map((o) => (
                                            <tr key={o.id}>
                                                <td className="px-2 py-2">
                                                    <p className="font-medium">{o.displayName}</p>
                                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>/{o.slug}</p>
                                                </td>
                                                <td className="px-2 py-2">{o.mpConnected ? 'Conectado' : 'Pendiente'}</td>
                                                <td className="px-2 py-2">{o.eventsCount}</td>
                                                <td className="px-2 py-2 text-right font-semibold">{formatClp(o.paidGrossAmount)}</td>
                                                <td className="px-2 py-2 text-right">
                                                    <PanelButton
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => void grantPilotPro(o.accountId, o.displayName)}
                                                    >
                                                        Dar Pro 30d
                                                    </PanelButton>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                            <h2 className="text-base font-semibold">Eventos recientes ({data.events.length})</h2>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                        <tr>
                                            <th className="px-2 py-2">Evento</th>
                                            <th className="px-2 py-2">Estado</th>
                                            <th className="px-2 py-2">Tickets</th>
                                            <th className="px-2 py-2 text-right">Bruto</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                                        {data.events.map((ev) => (
                                            <tr key={ev.id}>
                                                <td className="px-2 py-2">
                                                    <p className="font-medium">{ev.title}</p>
                                                    <p className="text-[11px]" style={{ color: 'var(--fg-muted)' }}>{ev.organizerName}</p>
                                                </td>
                                                <td className="px-2 py-2">{ev.status}</td>
                                                <td className="px-2 py-2">{ev.ticketsSold}</td>
                                                <td className="px-2 py-2 text-right font-semibold">{formatClp(ev.grossRevenue)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    </div>

                    {/* Auditoría */}
                    <section className="rounded-2xl border p-4 space-y-3" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
                        <h2 className="text-base font-semibold">Auditoría reciente</h2>
                        {data.auditLogs.length === 0 ? (
                            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>Sin registros de auditoría aún.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b" style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}>
                                        <tr>
                                            <th className="px-2 py-2">Entidad</th>
                                            <th className="px-2 py-2">Acción</th>
                                            <th className="px-2 py-2">Actor</th>
                                            <th className="px-2 py-2">Fecha</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
                                        {data.auditLogs.map((log) => (
                                            <tr key={log.id}>
                                                <td className="px-2 py-2 font-mono">{log.entityType}:{log.entityId.slice(0, 8)}</td>
                                                <td className="px-2 py-2 font-medium">{log.action}</td>
                                                <td className="px-2 py-2">{log.actorEmail ?? 'Sistema'}</td>
                                                <td className="px-2 py-2">{new Date(log.createdAt).toLocaleString('es-CL')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </>
            )}
        </div>
    );
}

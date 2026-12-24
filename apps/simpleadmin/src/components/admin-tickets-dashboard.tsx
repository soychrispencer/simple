'use client';

import { formatClp } from '@simple/utils';
import { useCallback, useEffect, useState } from 'react';
import { IconRefresh } from '@tabler/icons-react';
import { PanelButton, PanelNotice, usePanelConfirm, PanelStatCard, PanelCard, PanelPageHeader, SkeletonList } from '@simple/ui/panel';
import {
    fetchAdminTicketsOverview,
    grantAdminTicketOrganizerLicense,
    updateAdminTicketPlan,
    type AdminTicketsOverview,
} from '@/lib/api';

const BILLING_LABELS: Record<string, string> = { free: '', per_event: 'por evento', monthly: 'al mes', yearly: 'al año' };
const EVENT_STATUS_LABELS: Record<string, string> = { draft: 'Borrador', published: 'Publicado', paused: 'Pausado', sold_out: 'Agotado', cancelled: 'Cancelado', completed: 'Terminado', finished: 'Terminado' };

export function AdminTicketsDashboard() {
    const { prompt } = usePanelConfirm();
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
                    ? 'Plan confirmado.'
                    : 'Plan en prueba.',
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
        const input = await prompt({
            title: 'Cambiar precio del plan',
            message: 'El nuevo precio se aplica a las próximas compras.',
            inputLabel: 'Precio en pesos',
            inputType: 'number',
            defaultValue: String(currentPrice),
            confirmLabel: 'Guardar',
        });
        if (input === null) return;
        const parsed = Math.max(0, Math.round(Number(input)));
        // Vacío no es gratis: Number('') daría 0.
        if (!input.trim() || Number.isNaN(parsed)) {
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
        <div className="container-app panel-page space-y-5 py-6">
            <PanelPageHeader
                title="SimpleTickets"
                description="Organizadores, eventos, pagos por revisar y planes."
                actions={
                    <PanelButton variant="secondary" onClick={() => void load()} disabled={loading}>
                        <IconRefresh size={16} /> Actualizar
                    </PanelButton>
                }
            />

            {notice ? <PanelNotice tone="success">{notice}</PanelNotice> : null}
            {error ? <PanelNotice tone="error">{error}</PanelNotice> : null}

            {loading || !data ? (
                <SkeletonList count={5} />
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <PanelStatCard label="Organizadores" value={data.metrics.organizersCount} meta={<>{data.metrics.mpConnectedCount} con Mercado Pago</>} />
                        <PanelStatCard label="Eventos" value={data.metrics.eventsCount} meta={<>{data.metrics.publishedEventsCount} publicados/activos</>} />
                        <PanelStatCard label="Volumen procesado" value={formatClp(data.metrics.paidGrossAmount)} meta={<>{data.metrics.paidOrdersCount} órdenes · Comisión Simple: {formatClp(data.metrics.platformFeeAmount)}</>} />
                        <PanelStatCard label="Incidentes / Revisión" value={data.metrics.webhookIncidentsCount} meta={<>{data.metrics.pendingRefundsCount} devoluciones pendientes/revisión</>} />
                    </div>

                    {/* Incidentes operativos */}
                    <PanelCard className="space-y-3">
                        <h2 className="text-sm font-semibold text-(--fg)">Pagos y devoluciones por revisar ({data.incidents.length})</h2>
                        {data.incidents.length === 0 ? (
                            <p className="text-xs text-(--fg-muted)">No hay nada por revisar.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="table-stack w-full text-left text-xs">
                                    <thead className="border-b border-(--border) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-3 py-2">Origen</th>
                                            <th className="px-3 py-2">Referencia</th>
                                            <th className="px-3 py-2">Estado</th>
                                            <th className="px-3 py-2">Detalle</th>
                                            <th className="px-3 py-2">Fecha</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {data.incidents.map((inc) => (
                                            <tr key={`${inc.source}-${inc.id}`}>
                                                <td data-label="Origen" className="px-3 py-2 font-medium uppercase">{inc.source}</td>
                                                <td data-label="Referencia" className="px-3 py-2 font-mono">{inc.reference}</td>
                                                <td data-label="Estado" className="px-3 py-2">{inc.status}</td>
                                                <td data-label="Detalle" className="px-3 py-2">{inc.detail ?? '—'}</td>
                                                <td data-label="Fecha" className="px-3 py-2">{new Date(inc.createdAt).toLocaleString('es-CL')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </PanelCard>

                    {/* Planes configurables */}
                    <PanelCard className="space-y-3">
                        <div>
                            <h2 className="text-sm font-semibold text-(--fg)">Planes</h2>
                            <p className="text-xs text-(--fg-muted)">
                                Precio, límites y estado de cada plan.
                            </p>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {data.plans.map((plan) => (
                                <div key={plan.id} className="rounded-xl border border-(--border) p-3 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-semibold text-sm">{plan.name}</span>
                                        <span className="rounded-full border border-(--border) px-2 py-0.5 text-2xs font-medium text-(--fg-muted)">
                                            {plan.isHypothesis ? 'En prueba' : 'Confirmado'}
                                        </span>
                                    </div>
                                    <p className="text-base font-semibold">
                                        {formatClp(plan.priceClp)} <span className="text-xs font-normal">{BILLING_LABELS[plan.billingMode] ?? plan.billingMode}</span>
                                    </p>
                                    <p className="text-2xs text-(--fg-muted)">
                                        Eventos activos: {plan.limits?.maxActiveEvents ?? 'sin límite'} · Equipo: {plan.limits?.maxStaffMembers ?? 'sin límite'}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                        <PanelButton variant="secondary" size="sm" onClick={() => void editPlanPrice(plan.id, plan.priceClp)}>
                                            Editar precio
                                        </PanelButton>
                                        <PanelButton variant="secondary" size="sm" onClick={() => void togglePlanActive(plan.id, plan.isActive)}>
                                            {plan.isActive ? 'Desactivar' : 'Activar'}
                                        </PanelButton>
                                        <PanelButton variant="secondary" size="sm" onClick={() => void togglePlanHypothesis(plan.id, plan.isHypothesis)}>
                                            {plan.isHypothesis ? 'Confirmar' : 'Volver a prueba'}
                                        </PanelButton>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </PanelCard>

                    {/* Organizadores & Eventos */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <PanelCard className="space-y-3">
                            <h2 className="text-sm font-semibold text-(--fg)">Organizadores ({data.organizers.length})</h2>
                            <div className="overflow-x-auto">
                                <table className="table-stack w-full text-left text-xs">
                                    <thead className="border-b border-(--border) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-2 py-2">Nombre</th>
                                            <th className="px-2 py-2">Mercado Pago</th>
                                            <th className="px-2 py-2">Eventos</th>
                                            <th className="px-2 py-2 text-right">Ventas</th>
                                            <th className="px-2 py-2 text-right">Prueba</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {data.organizers.map((o) => (
                                            <tr key={o.id}>
                                                <td data-label="Nombre" className="px-2 py-2">
                                                    <p className="font-medium">{o.displayName}</p>
                                                    <p className="text-2xs text-(--fg-muted)">/{o.slug}</p>
                                                </td>
                                                <td data-label="Mercado Pago" className="px-2 py-2">{o.mpConnected ? 'Conectado' : 'Pendiente'}</td>
                                                <td data-label="Eventos" className="px-2 py-2">{o.eventsCount}</td>
                                                <td data-label="Ventas" className="px-2 py-2 text-right font-semibold">{formatClp(o.paidGrossAmount)}</td>
                                                <td data-label="Prueba" className="px-2 py-2 text-right">
                                                    <PanelButton
                                                        variant="secondary"
                                                        size="sm"
                                                        onClick={() => void grantPilotPro(o.accountId, o.displayName)}
                                                    >
                                                        Dar Pro 30 días
                                                    </PanelButton>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </PanelCard>

                        <PanelCard className="space-y-3">
                            <h2 className="text-sm font-semibold text-(--fg)">Eventos recientes ({data.events.length})</h2>
                            <div className="overflow-x-auto">
                                <table className="table-stack w-full text-left text-xs">
                                    <thead className="border-b border-(--border) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-2 py-2">Evento</th>
                                            <th className="px-2 py-2">Estado</th>
                                            <th className="px-2 py-2">Entradas</th>
                                            <th className="px-2 py-2 text-right">Vendido</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {data.events.map((ev) => (
                                            <tr key={ev.id}>
                                                <td data-label="Evento" className="px-2 py-2">
                                                    <p className="font-medium">{ev.title}</p>
                                                    <p className="text-2xs text-(--fg-muted)">{ev.organizerName}</p>
                                                </td>
                                                <td data-label="Estado" className="px-2 py-2">{EVENT_STATUS_LABELS[ev.status] ?? ev.status}</td>
                                                <td data-label="Entradas" className="px-2 py-2">{ev.ticketsSold}</td>
                                                <td data-label="Vendido" className="px-2 py-2 text-right font-semibold">{formatClp(ev.grossRevenue)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </PanelCard>
                    </div>

                    {/* Auditoría */}
                    <PanelCard className="space-y-3">
                        <h2 className="text-sm font-semibold text-(--fg)">Auditoría reciente</h2>
                        {data.auditLogs.length === 0 ? (
                            <p className="text-xs text-(--fg-muted)">Sin registros de auditoría aún.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="table-stack w-full text-left text-xs">
                                    <thead className="border-b border-(--border) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-2 py-2">Entidad</th>
                                            <th className="px-2 py-2">Acción</th>
                                            <th className="px-2 py-2">Actor</th>
                                            <th className="px-2 py-2">Fecha</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {data.auditLogs.map((log) => (
                                            <tr key={log.id}>
                                                <td data-label="Entidad" className="px-2 py-2 font-mono">{log.entityType}:{log.entityId.slice(0, 8)}</td>
                                                <td data-label="Acción" className="px-2 py-2 font-medium">{log.action}</td>
                                                <td data-label="Actor" className="px-2 py-2">{log.actorEmail ?? 'Sistema'}</td>
                                                <td data-label="Fecha" className="px-2 py-2">{new Date(log.createdAt).toLocaleString('es-CL')}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </PanelCard>
                </>
            )}
        </div>
    );
}

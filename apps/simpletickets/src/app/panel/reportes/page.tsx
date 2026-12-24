'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconDownload, IconRefresh } from '@tabler/icons-react';
import type { TicketEventView, TicketReportsResponse } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, PanelSectionTabs, PanelSelect, useToast } from '@simple/ui/panel';
import { salesTabs } from '@/components/panel/panel-section-tabs';
import { fetchOrganizerEvents, fetchTicketReports, getSalesExportCsvUrl } from '@/lib/tickets-api';
import { formatClp } from '@/lib/format';

export default function OrganizerReportsPage() {
    const { toast } = useToast();
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [eventId, setEventId] = useState('');
    const [rangeDays, setRangeDays] = useState(30);
    const [report, setReport] = useState<TicketReportsResponse | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void fetchOrganizerEvents()
            .then(setEvents)
            .catch(() => toast('No pudimos cargar tus eventos para filtrar. Actualiza la página.', 'error'));
    }, [toast]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetchTicketReports({ eventId: eventId || null, rangeDays });
            setReport(res);
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando reportes', 'error');
        } finally {
            setLoading(false);
        }
    }, [eventId, rangeDays, toast]);

    useEffect(() => {
        void load();
    }, [load]);

    const maxDayRevenue = report
        ? Math.max(1, ...report.byDay.map((d) => d.grossRevenue))
        : 1;

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Reportes y rendimiento"
                description="Analiza recaudación diaria, desempeño por tipo de entrada, uso de cupones y tasa real de asistencia."
                actions={
                    <div className="flex flex-wrap gap-2">
                        <a href={getSalesExportCsvUrl({ eventId: eventId || null })} download>
                            <PanelButton variant="secondary" size="sm">
                                <IconDownload size={15} />
                                Exportar ventas CSV
                            </PanelButton>
                        </a>
                        <PanelButton variant="secondary" size="sm" onClick={() => void load()}>
                            <IconRefresh size={15} />
                            Actualizar
                        </PanelButton>
                    </div>
                }
            />

            <PanelSectionTabs items={salesTabs} activeKey="reportes" />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <PanelSelect
                    value={eventId}
                    onChange={(e) => setEventId(e.target.value)}
                >
                    <option value="">Todos los eventos</option>
                    {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                    ))}
                </PanelSelect>
                <PanelSelect
                    value={String(rangeDays)}
                    onChange={(e) => setRangeDays(Number(e.target.value))}
                >
                    <option value="7">Últimos 7 días</option>
                    <option value="30">Últimos 30 días</option>
                    <option value="90">Últimos 90 días</option>
                    <option value="365">Último año</option>
                </PanelSelect>
            </div>

            {loading || !report ? (
                <PanelCard className="p-8 text-center text-sm text-(--fg-muted)">Cargando métricas…</PanelCard>
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Recaudación bruta</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(report.summary.grossRevenue)}</p>
                            <p className="text-2xs text-(--fg-muted)">{report.summary.paidOrders} órdenes pagadas</p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Neto organizador</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(report.summary.netRevenue)}</p>
                            <p className="text-2xs text-(--accent)">Comisión SimpleTickets: $0</p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Asistencia en puerta</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">{report.summary.attendanceRate}%</p>
                            <p className="text-2xs text-(--fg-muted)">
                                {report.summary.admittedTickets} de {report.summary.totalTicketsSold} entradas
                            </p>
                        </PanelCard>
                        <PanelCard className="p-4">
                            <p className="text-xs text-(--fg-muted)">Descuentos y devoluciones</p>
                            <p className="mt-1 text-xl font-semibold text-(--fg)">{formatClp(report.summary.discountTotal)}</p>
                            <p className="text-2xs text-(--fg-muted)">
                                Reembolsado: {formatClp(report.summary.refundedAmount)}
                            </p>
                        </PanelCard>
                    </div>

                    <PanelCard className="p-5 space-y-4">
                        <h2 className="text-sm font-semibold text-(--fg)">Evolución diaria de ventas</h2>
                        {report.byDay.length === 0 ? (
                            <p className="text-xs text-(--fg-muted)">Sin órdenes pagadas en este período.</p>
                        ) : (
                            <div className="space-y-2.5">
                                {report.byDay.map((day) => {
                                    const widthPct = Math.max(4, Math.round((day.grossRevenue / maxDayRevenue) * 100));
                                    return (
                                        <div key={day.date} className="grid grid-cols-1 items-center gap-3 text-xs sm:grid-cols-[110px_1fr_140px]">
                                            <span className="font-mono text-(--fg-secondary)">{day.date}</span>
                                            <div className="h-2.5 overflow-hidden rounded-full bg-(--bg-subtle)">
                                                <div
                                                    className="h-full rounded-full bg-(--accent)"
                                                    style={{ width: `${widthPct}%` }}
                                                />
                                            </div>
                                            <div className="text-right font-medium text-(--fg)">
                                                {formatClp(day.grossRevenue)}{' '}
                                                <span className="text-(--fg-muted)">({day.tickets} tk)</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </PanelCard>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        <PanelCard className="overflow-hidden">
                            <div className="border-b border-(--border) px-4 py-3">
                                <h2 className="text-sm font-semibold text-(--fg)">Rendimiento por tipo de entrada</h2>
                            </div>
                            {report.byTicketType.length === 0 ? (
                                <p className="p-4 text-xs text-(--fg-muted)">Sin tipos de entrada registrados.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                            <tr>
                                                <th className="px-4 py-2.5">Entrada</th>
                                                <th className="px-4 py-2.5">Vendidas</th>
                                                <th className="px-4 py-2.5 text-right">Ingresos</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-(--border)">
                                            {report.byTicketType.map((row) => (
                                                <tr key={row.ticketTypeId}>
                                                    <td className="px-4 py-2.5">
                                                        <p className="font-medium text-(--fg)">{row.name}</p>
                                                        <p className="text-2xs text-(--fg-muted)">{row.eventTitle}</p>
                                                    </td>
                                                    <td className="px-4 py-2.5">
                                                        {row.sold} / {row.quota ?? '∞'}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-semibold text-(--fg)">
                                                        {formatClp(row.revenue)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </PanelCard>

                        <PanelCard className="overflow-hidden">
                            <div className="border-b border-(--border) px-4 py-3">
                                <h2 className="text-sm font-semibold text-(--fg)">Impacto de cupones</h2>
                            </div>
                            {report.byCoupon.length === 0 ? (
                                <p className="p-4 text-xs text-(--fg-muted)">No se han aplicado cupones en órdenes pagadas.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                        <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                            <tr>
                                                <th className="px-4 py-2.5">Código</th>
                                                <th className="px-4 py-2.5">Órdenes</th>
                                                <th className="px-4 py-2.5 text-right">Descuento</th>
                                                <th className="px-4 py-2.5 text-right">Venta neta</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-(--border)">
                                            {report.byCoupon.map((c) => (
                                                <tr key={c.couponId}>
                                                    <td className="px-4 py-2.5 font-mono font-semibold text-(--fg)">{c.code}</td>
                                                    <td className="px-4 py-2.5">{c.orders}</td>
                                                    <td className="px-4 py-2.5 text-right text-(--fg-secondary)">
                                                        -{formatClp(c.discountTotal)}
                                                    </td>
                                                    <td className="px-4 py-2.5 text-right font-semibold text-(--fg)">
                                                        {formatClp(c.revenueGenerated)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </PanelCard>
                    </div>

                    {report.byPromoter && report.byPromoter.length > 0 ? (
                        <PanelCard className="overflow-hidden">
                            <div className="border-b border-(--border) px-4 py-3">
                                <h2 className="text-sm font-semibold text-(--fg)">Atribución por promotores</h2>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="border-b border-(--border) bg-(--bg-subtle) text-(--fg-muted)">
                                        <tr>
                                            <th className="px-4 py-2.5">Promotor</th>
                                            <th className="px-4 py-2.5">Código</th>
                                            <th className="px-4 py-2.5">Órdenes / Entradas</th>
                                            <th className="px-4 py-2.5 text-right">Ventas atribuidas</th>
                                            <th className="px-4 py-2.5 text-right">Comisión estimada</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-(--border)">
                                        {report.byPromoter.map((p) => (
                                            <tr key={p.promoterId}>
                                                <td className="px-4 py-2.5 font-medium text-(--fg)">{p.name}</td>
                                                <td className="px-4 py-2.5 font-mono">{p.code}</td>
                                                <td className="px-4 py-2.5">{p.orders} / {p.ticketsSold} tk</td>
                                                <td className="px-4 py-2.5 text-right font-semibold">{formatClp(p.revenueGenerated)}</td>
                                                <td className="px-4 py-2.5 text-right">{formatClp(p.estimatedCommission)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </PanelCard>
                    ) : null}
                </>
            )}
        </div>
    );
}

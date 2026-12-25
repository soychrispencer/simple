'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IconDownload } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelSectionTabs, useToast } from '@simple/ui/panel';
import type { TicketEventView, TicketReportsResponse } from '@simple/types';
import { salesTabs } from '@/components/panel/panel-section-tabs';
import { fetchOrganizerEvents, fetchTicketReports, getSalesExportCsvUrl } from '@/lib/tickets-api';
import { formatClp, plural } from '@/lib/format';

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
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="panel-title-row flex items-center justify-between gap-3">
                <h1 className="type-page-title">Reportes</h1>
                <a href={getSalesExportCsvUrl({ eventId: eventId || null })} download className="simple-chip"><IconDownload size={18} aria-hidden />Planilla</a>
            </header>
            <PanelSectionTabs items={salesTabs} activeKey="reportes" />
            <div className="grid gap-3 sm:grid-cols-2">
                <select aria-label="Evento" className="form-select" value={eventId} onChange={(e) => setEventId(e.target.value)}>
                    <option value="">Todos los eventos</option>
                    {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
                </select>
                <select aria-label="Período" className="form-select" value={String(rangeDays)} onChange={(e) => setRangeDays(Number(e.target.value))}>
                    <option value="7">Últimos 7 días</option>
                    <option value="30">Últimos 30 días</option>
                    <option value="90">Últimos 90 días</option>
                    <option value="365">Último año</option>
                </select>
            </div>

            {!report ? (loading ? <SimpleLoading label="Cargando reportes" /> : null) : (
                <div className={`grid grid-cols-[minmax(0,1fr)] gap-4 transition-opacity ${loading ? 'opacity-60' : ''}`}>
                    <div className="grid gap-3 lg:grid-cols-3">
                        <div className="simple-card simple-card--signal p-6">
                            <p className="font-semibold">Vendido</p>
                            <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums">{formatClp(report.summary.grossRevenue)}</p>
                            <p className="mt-3 text-sm">{plural(report.summary.paidOrders, 'orden pagada', 'órdenes pagadas')}, recibes {formatClp(report.summary.netRevenue)}</p>
                        </div>
                        <div className="simple-card p-6">
                            <p className="font-semibold">Asistencia</p>
                            <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums">{report.summary.attendanceRate}%</p>
                            <progress className="simple-progress mt-4" value={report.summary.attendanceRate} max={100} aria-label="Asistencia" />
                            <p className="mt-2 text-sm text-(--fg-muted)">Entraron {report.summary.admittedTickets} de {report.summary.totalTicketsSold}</p>
                        </div>
                        <div className="simple-card p-6">
                            <p className="font-semibold">Descuentos</p>
                            <p className="mt-2 text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums">{formatClp(report.summary.discountTotal)}</p>
                            <p className="mt-3 text-sm text-(--fg-muted)">Devuelto {formatClp(report.summary.refundedAmount)}</p>
                        </div>
                    </div>

                    <section className="simple-card p-6">
                        <h2 className="text-xl font-semibold tracking-tight">Ventas por día</h2>
                        {report.byDay.length === 0 ? <p className="mt-1 text-(--fg-muted)">Sin ventas en este período.</p> : (
                            <ul className="mt-4 grid gap-4">
                                {report.byDay.map((day) => (
                                    <li key={day.date} className="grid gap-1.5">
                                        <span className="flex justify-between gap-3 tabular-nums"><span className="text-(--fg-muted)">{formatDay(day.date)}, {plural(day.tickets, 'entrada')}</span><span className="font-semibold">{formatClp(day.grossRevenue)}</span></span>
                                        <progress className="simple-progress" value={day.grossRevenue} max={maxDayRevenue} aria-label={`Ventas del ${formatDay(day.date)}`} />
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-2">
                        <ReportTable title="Por tipo de entrada" empty="Sin entradas todavía." head={['Entrada', 'Vendidas', 'Ingresos']}
                            rows={report.byTicketType.map((row) => ({ key: row.ticketTypeId, cells: [<>{row.name}<span className="block text-sm font-normal text-(--fg-muted)">{row.eventTitle}</span></>, row.quota ? `${row.sold} de ${row.quota}` : row.sold, formatClp(row.revenue)] }))} />
                        <ReportTable title="Códigos de descuento" empty="Nadie ha usado un código en este período." head={['Código', 'Órdenes', 'Descuento', 'Vendido']}
                            rows={report.byCoupon.map((c) => ({ key: c.couponId, cells: [c.code, c.orders, formatClp(c.discountTotal), formatClp(c.revenueGenerated)] }))} />
                        {report.byPromoter?.length ? (
                            <ReportTable title="Promotores" empty="" head={['Promotor', 'Entradas', 'Vendido', 'Comisión']}
                                rows={report.byPromoter.map((p) => ({ key: p.promoterId, cells: [<>{p.name}<span className="block text-sm font-normal text-(--fg-muted)">{p.code}</span></>, p.ticketsSold, formatClp(p.revenueGenerated), formatClp(p.estimatedCommission)] }))} />
                        ) : null}
                    </div>
                </div>
            )}
        </div>
    );
}

const formatDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

function ReportTable({ title, empty, head, rows }: { title: string; empty: string; head: string[]; rows: Array<{ key: string; cells: ReactNode[] }> }) {
    return (
        <section className="simple-card p-6">
            <h2 className="mb-2 text-xl font-semibold tracking-tight">{title}</h2>
            {rows.length === 0 ? <p className="text-(--fg-muted)">{empty}</p> : (
                <div className="simple-table">
                    <table>
                        <thead><tr>{head.map((label, i) => <th key={label} scope="col" className={i ? 'text-right' : ''}>{label}</th>)}</tr></thead>
                        <tbody>{rows.map((row) => <tr key={row.key}>{row.cells.map((cell, i) => <td key={i} className={i ? 'text-right whitespace-nowrap' : 'font-semibold'}>{cell}</td>)}</tr>)}</tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

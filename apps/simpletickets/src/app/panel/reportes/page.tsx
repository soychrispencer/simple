'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IconDownload } from '@tabler/icons-react';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelBarsCard, PanelNumbers, useToast } from '@simple/ui/panel';
import type { TicketEventView, TicketReportsResponse } from '@simple/types';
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

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="panel-title-row flex flex-wrap items-center justify-between gap-3">
                <h1 className="type-page-title">Estadísticas</h1>
                <a href={getSalesExportCsvUrl({ eventId: eventId || null })} download className="simple-chip"><IconDownload size={18} aria-hidden />Exportar</a>
            </header>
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
                    <PanelNumbers
                        signal={{ title: 'Vendido', value: formatClp(report.summary.grossRevenue), detail: plural(report.summary.paidOrders, 'orden pagada', 'órdenes pagadas') }}
                        rows={[
                            { label: 'Recibes', value: formatClp(report.summary.netRevenue) },
                            ...(report.summary.totalTicketsSold > 0 ? [{ label: 'Entraron', value: `${report.summary.admittedTickets} de ${report.summary.totalTicketsSold}` }] : []),
                            ...(report.summary.discountTotal > 0 ? [{ label: 'En descuentos', value: formatClp(report.summary.discountTotal) }] : []),
                            ...(report.summary.refundedAmount > 0 ? [{ label: 'Devuelto', value: formatClp(report.summary.refundedAmount) }] : []),
                        ]}
                    />

                    <PanelBarsCard
                        title="Ventas por día"
                        empty="Sin ventas en este período."
                        items={report.byDay.map((day) => ({ key: day.date, label: formatDay(day.date), hint: plural(day.tickets, 'entrada'), value: formatClp(day.grossRevenue), amount: day.grossRevenue }))}
                    />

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

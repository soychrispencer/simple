'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconDownload } from '@tabler/icons-react';
import { PanelInsightsPage, PanelInsightsView, PanelRankCard, useToast } from '@simple/ui/panel';
import type { TicketEventView } from '@simple/types';
import type { InsightPeriod } from '@simple/utils';
import { fetchOrganizerEvents, fetchTicketInsights, getSalesExportCsvUrl, type TicketInsights } from '@/lib/tickets-api';
import { formatClp } from '@/lib/format';

const tickets = ['entrada', 'entradas'] as const;
const noMovement = ({ totals }: TicketInsights) => totals.orders + totals.visits === 0;
const SOURCES: Record<string, string> = { directo: 'Entraron directo', puerta: 'En la puerta', whatsapp: 'WhatsApp', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn' };
const sourceName = (source: string) => SOURCES[source] ?? source.charAt(0).toUpperCase() + source.slice(1);

export default function OrganizerReportsPage() {
    const { toast } = useToast();
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [eventId, setEventId] = useState('');

    useEffect(() => {
        void fetchOrganizerEvents()
            .then(setEvents)
            .catch(() => toast('No pudimos cargar tus eventos para filtrar. Actualiza la página.', 'error'));
    }, [toast]);

    const load = useCallback((period: InsightPeriod) => fetchTicketInsights(period, eventId || null), [eventId]);

    return (
        <div className="simple-enter min-w-0">
            <PanelInsightsPage
                load={load}
                isEmpty={noMovement}
                empty="Cuando alguien visite tu evento o compre una entrada lo verás aquí."
                filters={events.length > 1 ? (
                    <select aria-label="Evento" className="form-select w-full sm:w-64" value={eventId} onChange={(event) => setEventId(event.target.value)}>
                        <option value="">Todos los eventos</option>
                        {events.map((event) => <option key={event.id} value={event.id}>{event.title}</option>)}
                    </select>
                ) : null}
                actions={<a href={getSalesExportCsvUrl({ eventId: eventId || null })} download className="simple-chip"><IconDownload size={18} aria-hidden />Exportar</a>}
            >
                {(data, busy) => (
                    <PanelInsightsView
                        data={data}
                        busy={busy}
                        action={(lead) => (lead === 'received' ? { label: 'Ver mis ventas', href: '/panel/ventas' } : undefined)}
                        metrics={[
                            { key: 'received', label: 'Recibido', title: 'Recibiste', money: formatClp, lead: true },
                            { key: 'tickets', label: 'Entradas vendidas', unit: tickets, lead: true },
                            { key: 'visits', label: 'Visitas', unit: ['visita', 'visitas'], lead: true },
                            { key: 'orders', label: 'Compras' },
                            { key: 'averageOrder', label: 'Compra promedio', money: formatClp, dashAtZero: true },
                            { key: 'newBuyers', label: 'Compradores nuevos' },
                        ]}
                    >
                        {eventId ? null : <PanelRankCard title="Tus eventos" unit={tickets} money={formatClp} items={data.lists.events} />}
                        <PanelRankCard title="Por tipo de entrada" unit={tickets} money={formatClp} items={data.lists.types} />
                        <PanelRankCard title="De dónde llegan" unit={tickets} money={formatClp} items={data.lists.sources.map((row) => ({ ...row, label: sourceName(row.label) }))} />
                        <PanelRankCard title="Tus promotores" unit={tickets} money={formatClp} items={data.lists.promoters} />
                        <PanelRankCard title="Códigos de descuento" unit={tickets} money={formatClp} items={data.lists.coupons} />
                    </PanelInsightsView>
                )}
            </PanelInsightsPage>
        </div>
    );
}

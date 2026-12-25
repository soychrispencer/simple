'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { TicketEventView } from '@simple/types';
import { SimpleLoading } from '@simple/ui/layout';
import { PanelPageHeader, PanelSectionTabs } from '@simple/ui/panel';
import { EventAddons } from '@/components/panel/event/event-addons';
import { EventBoxOffice } from '@/components/panel/event/event-box-office';
import { EventMore } from '@/components/panel/event/event-more';
import { EventAccessRequests, EventCourtesies, EventWaitlist } from '@/components/panel/event/event-people';
import { EventSeatMap } from '@/components/panel/event/event-seat-map';
import { EventSummary } from '@/components/panel/event/event-summary';
import { EventWizard } from '@/components/panel/event-wizard';
import { eventStatusLabel, formatEventDate } from '@/lib/format';
import { fetchOrganizerEvent } from '@/lib/tickets-api';

const TABS = [
    { key: 'resumen', label: 'Resumen' }, { key: 'editar', label: 'Editar' }, { key: 'taquilla', label: 'Taquilla' }, { key: 'invitados', label: 'Invitados' },
    { key: 'adicionales', label: 'Adicionales' }, { key: 'mapa', label: 'Butacas' }, { key: 'solicitudes', label: 'Solicitudes' }, { key: 'espera', label: 'Lista de espera' }, { key: 'mas', label: 'Fechas y más' },
];

export default function TicketEventPage() {
    const eventId = useParams<{ eventId: string }>()?.eventId ?? '';
    const [event, setEvent] = useState<TicketEventView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState('');

    useEffect(() => {
        let active = true;
        fetchOrganizerEvent(eventId).then((ev) => {
            if (!active) return;
            setEvent(ev);
            const asked = new URLSearchParams(window.location.search).get('ver') ?? '';
            setTab((prev) => prev || (TABS.some((t) => t.key === asked) ? asked : ev.status === 'draft' ? 'editar' : 'resumen'));
        }).catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Evento no encontrado'); });
        return () => { active = false; };
    }, [eventId]);

    if (error) return <p className="simple-notice simple-notice--error">{error}</p>;
    if (!event) return <SimpleLoading label="Cargando el evento" />;
    const tabs = TABS.filter((t) => t.key !== 'solicitudes' || event.ticketTypes.some((x) => x.requiresApproval));
    const select = (key: string) => { setTab(key); window.history.replaceState(null, '', `?ver=${key}`); };
    return (
        <div className="space-y-5">
            <PanelPageHeader title={event.title} description={`${eventStatusLabel(event.status)}, ${formatEventDate(event.startsAt, event.timezone)}`} />
            <PanelSectionTabs items={tabs.map((t) => ({ ...t, href: `?ver=${t.key}` }))} activeKey={tab} onChange={select} ariaLabel="Secciones del evento" />
            {tab === 'resumen' ? <EventSummary event={event} /> : null}
            {tab === 'editar' ? <EventWizard initialEvent={event} onSaved={setEvent} /> : null}
            {tab === 'taquilla' ? <EventBoxOffice event={event} onSold={setEvent} /> : null}
            {tab === 'invitados' ? <EventCourtesies event={event} /> : null}
            {tab === 'adicionales' ? <EventAddons event={event} /> : null}
            {tab === 'mapa' ? <EventSeatMap event={event} onSaved={setEvent} /> : null}
            {tab === 'solicitudes' ? <EventAccessRequests event={event} /> : null}
            {tab === 'espera' ? <EventWaitlist event={event} /> : null}
            {tab === 'mas' ? <EventMore event={event} onChange={setEvent} /> : null}
        </div>
    );
}

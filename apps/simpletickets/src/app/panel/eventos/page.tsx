'use client';

import { MediaImage } from '@simple/ui/content';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
    IconCopy,
    IconExternalLink,
    IconPlayerPause,
    IconPlayerPlay,
    IconPlus,
    IconQrcode,
} from '@tabler/icons-react';
import type { TicketEventView } from '@simple/types';
import { PanelButton, PanelCard, PanelPageHeader, useToast } from '@simple/ui/panel';
import { duplicateOrganizerEvent, fetchOrganizerEvents, updateOrganizerEvent } from '@/lib/tickets-api';
import { eventStatusLabel, formatClp, formatShortDate, plural } from '@/lib/format';

export default function OrganizerEventsPage() {
    const { toast } = useToast();
    const [events, setEvents] = useState<TicketEventView[]>([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<string | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setEvents(await fetchOrganizerEvents());
        } catch (err) {
            toast(err instanceof Error ? err.message : 'Error cargando eventos', 'error');
        } finally {
            setLoading(false);
        }
    }, [toast]);

    useEffect(() => {
        void load();
    }, [load]);

    async function handleStatusToggle(event: TicketEventView) {
        setBusyId(event.id);
        try {
            if (event.status === 'published') {
                await updateOrganizerEvent(event.id, { salesPaused: true });
                toast('Evento pausado', 'success');
            } else {
                await updateOrganizerEvent(event.id, { status: 'published' });
                toast('Evento publicado', 'success');
            }
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos actualizar el evento', 'error');
        } finally {
            setBusyId(null);
        }
    }

    async function handleDuplicate(eventId: string) {
        setBusyId(eventId);
        try {
            await duplicateOrganizerEvent(eventId);
            toast('Evento duplicado como borrador', 'success');
            await load();
        } catch (err) {
            toast(err instanceof Error ? err.message : 'No pudimos duplicar el evento', 'error');
        } finally {
            setBusyId(null);
        }
    }

    return (
        <div className="space-y-6">
            <PanelPageHeader
                title="Eventos"
                description="Crea borradores, configura tipos de entradas y publica cuando estés listo."
                actions={
                    <Link href="/panel/eventos/nuevo">
                        <PanelButton variant="accent" size="sm">
                            <IconPlus size={16} />
                            Crear evento
                        </PanelButton>
                    </Link>
                }
            />

            {loading ? (
                <div className="p-6 text-sm text-(--fg-muted)">Cargando eventos…</div>
            ) : events.length === 0 ? (
                <PanelCard className="p-10 text-center">
                    <p className="text-sm font-medium text-(--fg)">No tienes eventos creados todavía.</p>
                    <Link href="/panel/eventos/nuevo" className="mt-4 inline-block">
                        <PanelButton variant="accent" size="sm">Crear mi primer evento</PanelButton>
                    </Link>
                </PanelCard>
            ) : (
                <div className="space-y-4">
                    {events.map((event) => (
                        <PanelCard key={event.id} className="p-4 sm:p-5">
                            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                <div className="flex items-start gap-4">
                                    <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-(--border) bg-(--bg-subtle)">
                                        {event.coverImageUrl ? (
                                            <MediaImage src={event.coverImageUrl} alt="" className="h-full w-full object-cover" />
                                        ) : null}
                                    </div>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="text-base font-semibold text-(--fg)">{event.title}</h2>
                                            <span className="rounded-full border border-(--border) px-2.5 py-0.5 text-2xs font-semibold text-(--fg-secondary)">
                                                {eventStatusLabel(event.status)}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-xs text-(--fg-muted)">
                                            {formatShortDate(event.startsAt, event.timezone)} · {event.venueName}
                                        </p>
                                        <p className="mt-1 text-xs font-medium text-(--fg-secondary)">
                                            {event.ticketsSold} entradas vendidas · Recaudado: {formatClp(event.grossSales)} · {plural(event.ticketTypes.length, 'tipo')}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {(event.status === 'published' || event.status === 'sold_out') ? (
                                        <Link href={`/evento/${encodeURIComponent(event.slug)}`} target="_blank">
                                            <PanelButton variant="secondary" size="sm">
                                                <IconExternalLink size={14} />
                                                Ver página
                                            </PanelButton>
                                        </Link>
                                    ) : null}
                                    <Link href={`/panel/accesos?eventId=${encodeURIComponent(event.id)}`}>
                                        <PanelButton variant="secondary" size="sm">
                                            <IconQrcode size={14} />
                                            Puerta
                                        </PanelButton>
                                    </Link>
                                    <PanelButton
                                        variant="secondary"
                                        size="sm"
                                        disabled={busyId === event.id}
                                        onClick={() => handleStatusToggle(event)}
                                    >
                                        {event.status === 'published' ? <IconPlayerPause size={14} /> : <IconPlayerPlay size={14} />}
                                        {event.status === 'published' ? 'Pausar' : 'Publicar'}
                                    </PanelButton>
                                    <PanelButton
                                        variant="secondary"
                                        size="sm"
                                        disabled={busyId === event.id}
                                        onClick={() => handleDuplicate(event.id)}
                                    >
                                        <IconCopy size={14} />
                                        Duplicar
                                    </PanelButton>
                                    <Link href={`/panel/eventos/${encodeURIComponent(event.id)}`}>
                                        <PanelButton variant="primary" size="sm">Editar</PanelButton>
                                    </Link>
                                </div>
                            </div>
                        </PanelCard>
                    ))}
                </div>
            )}
        </div>
    );
}

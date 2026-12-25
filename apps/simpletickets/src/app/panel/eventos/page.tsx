'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { IconCopy, IconExternalLink, IconPlayerPause, IconPlayerPlay, IconPlus, IconQrcode } from '@tabler/icons-react';
import type { TicketEventView } from '@simple/types';
import { BrandIcon } from '@simple/ui/brand';
import { MediaImage } from '@simple/ui/content';
import { SimpleAction, SimpleLoading, SimpleMenu, SimpleTabs } from '@simple/ui/layout';
import { useToast } from '@simple/ui/panel';
import { messageOf } from '@/components/panel/fields';
import { duplicateOrganizerEvent, fetchOrganizerEvents, updateOrganizerEvent } from '@/lib/tickets-api';
import { eventStatusLabel, formatClp, formatShortDate } from '@/lib/format';

type View = 'next' | 'draft' | 'past';

function viewOf(event: TicketEventView): View {
    if (event.status === 'draft') return 'draft';
    return ['cancelled', 'completed'].includes(event.status) || Date.parse(event.endsAt) < Date.now() ? 'past' : 'next';
}

export default function OrganizerEventsPage() {
    const { toast } = useToast();
    const [events, setEvents] = useState<TicketEventView[] | null>(null);
    const [view, setView] = useState<View>('next');
    const [busyId, setBusyId] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            setEvents(await fetchOrganizerEvents());
        } catch (err) {
            setEvents((prev) => prev ?? []);
            toast(messageOf(err), 'error');
        }
    }, [toast]);
    useEffect(() => { void load(); }, [load]);

    async function run(id: string, action: () => Promise<unknown>, done: string) {
        setBusyId(id);
        try {
            await action();
            toast(done, 'success');
            await load();
        } catch (err) {
            toast(messageOf(err), 'error');
        } finally {
            setBusyId(null);
        }
    }

    if (!events) return <SimpleLoading label="Cargando tus eventos" />;
    const count = (key: View) => events.filter((event) => viewOf(event) === key).length;
    const shown = events
        .filter((event) => viewOf(event) === view)
        // Lo que viene, por fecha; lo que ya pasó, lo último primero.
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt) * (view === 'past' ? -1 : 1));

    return (
        <div className="simple-enter grid grid-cols-[minmax(0,1fr)] gap-5">
            <header className="panel-title-row flex flex-wrap items-center justify-between gap-3">
                <h1 className="type-page-title">Eventos</h1>
                <Link href="/panel/eventos/nuevo" className="simple-chip simple-chip--ink"><IconPlus size={18} aria-hidden /> Crear evento</Link>
            </header>
            {events.length === 0 ? (
                <div className="simple-card grid gap-5 p-6 lg:max-w-xl">
                    <div>
                        <p className="text-xl font-semibold tracking-tight">Tu primer evento es gratis</p>
                        <p className="mt-1 text-(--fg-muted)">Escribe lo que tienes o sube el afiche. Lo revisas antes de publicar.</p>
                    </div>
                    <SimpleAction href="/panel/eventos/nuevo" LinkComponent={Link}>Crear un evento</SimpleAction>
                </div>
            ) : (
                <>
                    <SimpleTabs label="Eventos" value={view} onChange={setView} items={[{ id: 'next', label: 'Próximos', count: count('next') }, { id: 'draft', label: 'Borradores', count: count('draft') }, { id: 'past', label: 'Anteriores', count: count('past') }]} />
                    {shown.length === 0 ? <p className="simple-card p-6 text-(--fg-muted)">No hay eventos aquí.</p> : (
                        <ul className="simple-card px-5 py-2">
                            {shown.map((event) => {
                                const url = `/panel/eventos/${encodeURIComponent(event.id)}`;
                                const open = event.status === 'published' || event.status === 'sold_out';
                                return (
                                    <li key={event.id} className="simple-row">
                                        <Link href={url} className="simple-row__main">
                                            <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-(--radius-small) bg-(--bg-muted) sm:w-28">
                                                {event.coverImageUrl ? <MediaImage src={event.coverImageUrl} alt="" className="size-full object-cover" /> : <BrandIcon appId="simpletickets" size="sm" variant="ghost" />}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="simple-row__title simple-row__title--wrap">{event.title}</span>
                                                <span className="simple-row__detail">{formatShortDate(event.startsAt, event.timezone)}, {event.venueName}</span>
                                                <span className="simple-row__detail">{event.status === 'published' || event.status === 'draft' ? '' : `${eventStatusLabel(event.status)}, `}{event.ticketsSold === 1 ? '1 vendida' : `${event.ticketsSold} vendidas`}{event.grossSales ? `, ${formatClp(event.grossSales)}` : ''}</span>
                                            </span>
                                        </Link>
                                        <SimpleMenu
                                            label={`Opciones de ${event.title}`}
                                            disabled={busyId === event.id}
                                            items={[
                                                open && { label: 'Ver página', icon: <IconExternalLink size={20} />, href: `/evento/${encodeURIComponent(event.slug)}`, external: true },
                                                view === 'next' && { label: 'Abrir la puerta', icon: <IconQrcode size={20} />, href: `/panel/accesos?eventId=${encodeURIComponent(event.id)}` },
                                                event.status === 'published' && { label: 'Pausar la venta', icon: <IconPlayerPause size={20} />, onSelect: () => void run(event.id, () => updateOrganizerEvent(event.id, { salesPaused: true }), 'Venta en pausa') },
                                                ['draft', 'sales_paused', 'scheduled'].includes(event.status) && { label: event.status === 'sales_paused' ? 'Reanudar la venta' : 'Publicar', icon: <IconPlayerPlay size={20} />, onSelect: () => void run(event.id, () => updateOrganizerEvent(event.id, { status: 'published' }), 'Evento publicado') },
                                                { label: 'Duplicar', icon: <IconCopy size={20} />, separated: true, onSelect: () => void run(event.id, () => duplicateOrganizerEvent(event.id), 'Quedó una copia en borradores') },
                                            ]}
                                        />
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </>
            )}
        </div>
    );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconArrowRight, IconCalendarEvent, IconCreditCard, IconPencil, IconQrcode } from '@tabler/icons-react';
import { SimpleAction, SimpleLoading, SimpleStatLink, SimpleTaskList, type SimpleTask } from '@simple/ui/layout';
import { fmtTodayLabel } from '@simple/utils';
import { fetchTicketsOverview, type OrganizerOverviewResponse } from '@/lib/tickets-api';
import { formatClp, formatShortDate, plural } from '@/lib/format';

const DAY = 86_400_000;

/** Inicio del panel: el evento que viene, lo pendiente y cuánto se ha vendido. */
export default function TicketsHomePage() {
    const [data, setData] = useState<OrganizerOverviewResponse | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        void fetchTicketsOverview().then((res) => { if (active) setData(res); }).catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, []);

    if (failed) return <p className="simple-notice simple-notice--error">No pudimos cargar tu resumen. Recarga la página en un momento.</p>;
    if (!data) return <SimpleLoading label="Cargando tu resumen" />;

    const { summary, organizer, payment } = data;
    const now = Date.now();
    const next = data.events.filter((event) => ['published', 'sold_out', 'sales_paused'].includes(event.status) && Date.parse(event.endsAt) >= now)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
    const drafts = data.events.filter((event) => event.status === 'draft');
    const settingUp = data.events.every((event) => event.status === 'draft');
    const isToday = Boolean(next && Date.parse(next.startsAt) - now < DAY);

    const steps: SimpleTask[] = [
        { icon: IconCreditCard, title: 'Conecta Mercado Pago', detail: 'El dinero de tus entradas llega directo a tu cuenta', href: '/panel/configuracion#pagos', done: payment.connected || Boolean(organizer.acceptsBankTransfer) },
        { icon: IconCalendarEvent, title: 'Crea tu evento', detail: 'Escríbelo o sube el afiche', href: '/panel/eventos/nuevo', done: data.events.length > 0 },
        { icon: IconPencil, title: 'Publícalo', detail: drafts[0] ? `${drafts[0].title} está en borrador` : 'Queda en la cartelera y listo para compartir', href: drafts[0] ? `/panel/eventos/${encodeURIComponent(drafts[0].id)}` : '/panel/eventos/nuevo' },
    ];
    const pending: SimpleTask[] = settingUp ? [] : [
        ...(!payment.connected ? [{ icon: IconCreditCard, title: 'Conecta Mercado Pago', detail: 'Para vender con tarjeta y recibir el dinero en tu cuenta', href: '/panel/configuracion#pagos' }] : []),
        ...drafts.slice(0, 3).map((event) => ({ icon: IconPencil, title: event.title, detail: 'En borrador, falta publicarlo', href: `/panel/eventos/${encodeURIComponent(event.id)}` })),
    ];
    const left = next ? next.ticketTypes.reduce((sum, type) => sum + type.quantity, 0) - next.ticketsSold : 0;

    return (
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <header className="mb-2 lg:col-span-3">
                <h1 className="type-page-title">{settingUp ? 'Prepara tu primer evento' : isToday ? 'Hoy es el día' : next ? 'Tu próximo evento' : 'Todo al día'}</h1>
                <p className="mt-2 text-(--fg-muted) first-letter:uppercase">{fmtTodayLabel('America/Santiago')}</p>
            </header>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">
                {settingUp ? <SimpleTaskList title="Para empezar a vender" tasks={steps} LinkComponent={Link} /> : null}
                {next ? (
                    <Link href={`/panel/eventos/${encodeURIComponent(next.id)}`} className="simple-card simple-card--signal block p-6">
                        <span className="block text-xl font-semibold tracking-tight">{next.title}</span>
                        <span className="mt-1 block text-sm">{formatShortDate(next.startsAt, next.timezone)}, {next.venueName}</span>
                        <span className="mt-8 block text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[3.5rem]">{next.ticketsSold.toLocaleString('es-CL')}</span>
                        <span className="mt-2 block text-sm">{next.ticketsSold === 1 ? 'entrada vendida' : 'entradas vendidas'}{left > 0 ? `, quedan ${left.toLocaleString('es-CL')}` : ''}</span>
                    </Link>
                ) : null}
                {pending.length > 0 ? <SimpleTaskList title="Pendientes" tasks={pending} LinkComponent={Link} /> : null}
                {next && isToday
                    ? <SimpleAction href={`/panel/accesos?eventId=${encodeURIComponent(next.id)}`} LinkComponent={Link}>Abrir la puerta</SimpleAction>
                    : <SimpleAction href="/panel/eventos/nuevo" LinkComponent={Link}>Crear un evento</SimpleAction>}
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                <div className="col-span-2 grid lg:col-span-1"><SimpleStatLink href="/panel/ventas" value={formatClp(summary.netCollected)} label={summary.providerFees > 0 ? 'Recibido, ya sin la tarifa de Mercado Pago' : 'Recibido'} LinkComponent={Link} /></div>
                <SimpleStatLink href="/panel/asistentes" value={summary.paidTickets.toLocaleString('es-CL')} label="Entradas vendidas" LinkComponent={Link} />
                <SimpleStatLink href="/panel/eventos" value={data.events.length.toLocaleString('es-CL')} label="Eventos" LinkComponent={Link} />
                {next ? (
                    <Link href={`/panel/accesos?eventId=${encodeURIComponent(next.id)}`} className="simple-card simple-card--small col-span-2 flex items-center justify-between gap-3 p-5 lg:col-span-1">
                        <span className="flex items-center gap-3 font-semibold"><IconQrcode size={20} aria-hidden />Escanear entradas</span>
                        <IconArrowRight size={20} className="shrink-0" aria-hidden />
                    </Link>
                ) : null}
                {organizer.slug ? (
                    <Link href={`/organizador/${encodeURIComponent(organizer.slug)}`} className="simple-card simple-card--small col-span-2 flex items-center justify-between gap-3 p-5 lg:col-span-1">
                        <span className="min-w-0"><span className="block font-semibold">Ver mi página</span><span className="block truncate text-sm text-(--fg-muted)">{organizer.displayName}, {plural(organizer.followers ?? 0, 'seguidor', 'seguidores')}</span></span>
                        <IconArrowRight size={20} className="shrink-0" aria-hidden />
                    </Link>
                ) : null}
            </div>
        </div>
    );
}

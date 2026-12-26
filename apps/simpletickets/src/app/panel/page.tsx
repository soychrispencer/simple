'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { IconCalendarEvent, IconCreditCard, IconPencil, IconQrcode } from '@tabler/icons-react';
import { SimpleListCard, SimpleTaskList, type SimpleTask } from '@simple/ui/layout';
import { PanelFiguresCard, PanelHome, PanelHomeAction, PanelHomeMain, PanelHomeSide, PanelMonthCard, PanelSignalCard, PanelStart, PanelPageLoading } from '@simple/ui/panel';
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
    if (!data) return <PanelPageLoading label="Cargando tu resumen" />;

    const { month, organizer, payment } = data;
    const now = Date.now();
    const [next, ...later] = data.events.filter((event) => ['published', 'sold_out', 'sales_paused'].includes(event.status) && Date.parse(event.endsAt) >= now)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const drafts = data.events.filter((event) => event.status === 'draft');
    const settingUp = data.events.every((event) => event.status === 'draft');
    const isToday = Boolean(next && Date.parse(next.startsAt) - now < DAY);

    const steps: SimpleTask[] = [
        { icon: IconCreditCard, title: 'Conecta Mercado Pago', detail: 'El dinero de tus entradas llega directo a tu cuenta', href: '/panel/configuracion?s=pagos', action: 'Conectar', done: payment.connected || Boolean(organizer.acceptsBankTransfer) },
        { icon: IconCalendarEvent, title: 'Crea tu evento', detail: 'Escríbelo o sube el afiche', href: '/panel/eventos/nuevo', action: 'Crear mi evento', done: data.events.length > 0 },
        { icon: IconPencil, title: 'Publícalo', detail: drafts[0] ? `${drafts[0].title} está en borrador` : 'Queda en la cartelera y listo para compartir', href: drafts[0] ? `/panel/eventos/${encodeURIComponent(drafts[0].id)}` : '/panel/eventos/nuevo', action: 'Publicarlo' },
    ];
    const pending: SimpleTask[] = settingUp ? [] : [
        ...(!payment.connected ? [{ icon: IconCreditCard, title: 'Conecta Mercado Pago', detail: 'Para vender con tarjeta y recibir el dinero en tu cuenta', href: '/panel/configuracion?s=pagos', action: 'Conectar' }] : []),
        ...drafts.slice(0, 3).map((event) => ({ icon: IconPencil, title: event.title, detail: 'En borrador, falta publicarlo', href: `/panel/eventos/${encodeURIComponent(event.id)}`, action: 'Terminar' })),
    ];
    const pageLinks = [
        ...(next && !isToday ? [{ href: `/panel/accesos?eventId=${encodeURIComponent(next.id)}`, title: 'Escanear entradas' }] : []),
        ...(organizer.slug ? [{ href: `/organizador/${encodeURIComponent(organizer.slug)}`, title: 'Ver mi página', detail: `${organizer.displayName}, ${plural(organizer.followers ?? 0, 'seguidor', 'seguidores')}` }] : []),
    ];
    const left = next ? next.ticketTypes.reduce((sum, type) => sum + type.quantity, 0) - next.ticketsSold : 0;

    return (
        <PanelHome
            title={settingUp ? 'Prepara tu primer evento' : isToday ? 'Hoy es el día' : next ? 'Tu próximo evento' : 'Todo al día'}
            description={fmtTodayLabel('America/Santiago')}
            actions={<PanelHomeAction href="/panel/eventos/nuevo" label="Crear evento" />}
        >

            <PanelHomeMain>
                {settingUp ? <PanelStart title="Para empezar a vender" steps={steps} signal={!next} /> : null}
                {next ? (
                    <PanelSignalCard
                        title={next.title}
                        aside={formatShortDate(next.startsAt, next.timezone)}
                        value={next.ticketsSold.toLocaleString('es-CL')}
                        detail={`${next.ticketsSold === 1 ? 'entrada vendida' : 'entradas vendidas'}${left > 0 ? `, quedan ${left.toLocaleString('es-CL')}` : ''}, en ${next.venueName}`}
                        action={isToday
                            ? { href: `/panel/accesos?eventId=${encodeURIComponent(next.id)}`, icon: IconQrcode, label: 'Abrir la puerta' }
                            : { href: `/panel/eventos/${encodeURIComponent(next.id)}`, label: 'Ver evento' }}
                    />
                ) : settingUp ? null : (
                    <PanelSignalCard text title="Lo que viene" value="Sin eventos por venir" detail="Crea el siguiente y compártelo" action={{ href: '/panel/eventos/nuevo', label: 'Crear evento' }} />
                )}
                <SimpleTaskList title="Pendientes" tasks={pending} LinkComponent={Link} />
                {later.length > 0 ? (
                    <SimpleListCard title="Lo que viene" seeAll={{ href: '/panel/eventos', label: 'Ver todos' }} LinkComponent={Link}>
                        {later.slice(0, 4).map((event) => (
                            <li key={event.id} className="simple-row">
                                <Link href={`/panel/eventos/${encodeURIComponent(event.id)}`} className="simple-row__main">
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title">{event.title}</span>
                                        <span className="simple-row__detail">{formatShortDate(event.startsAt, event.timezone)}, {event.venueName}</span>
                                    </span>
                                    <span className="simple-row__end">{plural(event.ticketsSold, 'vendida', 'vendidas')}</span>
                                </Link>
                            </li>
                        ))}
                    </SimpleListCard>
                ) : null}
            </PanelHomeMain>

            <PanelHomeSide>
                {month && !settingUp ? (
                    <PanelMonthCard
                        month={month}
                        statsHref="/panel/reportes"
                        metrics={[
                            { key: 'received', label: 'Recibido', money: formatClp, lead: true, href: '/panel/ventas' },
                            { key: 'tickets', label: 'Entradas vendidas', unit: ['entrada', 'entradas'], lead: true, href: '/panel/asistentes' },
                            { key: 'visits', label: 'Visitas', unit: ['visita', 'visitas'], lead: true },
                            { key: 'averageOrder', label: 'Compra promedio', money: formatClp, dashAtZero: true },
                            { key: 'newBuyers', label: 'Compradores nuevos' },
                        ]}
                        links={pageLinks}
                    />
                ) : pageLinks.length > 0 ? <PanelFiguresCard title="Tu página" figures={[]} links={pageLinks} /> : null}
                {settingUp ? (
                    <PanelFiguresCard
                        title="También puedes"
                        figures={[]}
                        links={[
                            { href: '/', title: 'Ver la cartelera', detail: 'Los eventos que ya están a la venta' },
                            { href: '/mis-entradas', title: 'Mis entradas', detail: 'Las que compraste para ti' },
                            { href: '/panel/equipo', title: 'Sumar a tu equipo', detail: 'Para vender y recibir en la puerta' },
                        ]}
                    />
                ) : null}
            </PanelHomeSide>
        </PanelHome>
    );
}

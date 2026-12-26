'use client';

import Link from 'next/link';
import { IconBell, IconCalendarHeart, IconCheck, IconClock, IconId, IconMap, IconMapPin, IconMusic, IconPhoto, IconReceipt2, IconUsersGroup, type Icon } from '@tabler/icons-react';
import { SimpleListCard, SimpleTaskList, type SimpleTask } from '@simple/ui/layout';
import { PanelFiguresCard, PanelHome, PanelHomeAction, PanelHomeMain, PanelHomeSide, PanelMonthCard, PanelSignalCard, PanelStart } from '@simple/ui/panel';
import { CLIENT_MARKETPLACE_HREF } from '@/lib/client-marketplace';
import { ClientShelf } from './home-client-shelf';
import { fmtTodayLabel, normalizeTimezone, todayKey } from '@simple/utils';
import { useSerenata, type Section } from '@/context/serenata-context';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
import { usePublishRequirements } from '@/hooks/use-publish-requirements';
import { useSerenataPanelFormat } from '@/hooks/use-serenata-panel-format';
import type { AppMode } from '@/lib/app-mode';
import { panelSectionHref } from '@/lib/panel-routes';
import { publicMariachiPath } from '@/lib/public-mariachi-routes';
import { eventDateYmd, isUpcomingScheduled, needsClosure, resolveSerenataBusinessTimezone } from '@/lib/serenata-dates';
import { serenataInsights } from '@/lib/serenata-insights';
import { isOwnerHomePendingMetric } from '@/lib/serenata-pending';
import type { Invitation, Profiles, Serenata } from '@/lib/serenatas-api';
import { MusicianAvailabilityToggle } from './musician-availability-toggle';
import { clientSerenataStatusLabel, money } from './shared';

type HomeViewProps = {
    mode: AppMode;
    ownerFeaturesEnabled: boolean;
    profiles: Profiles;
    serenatas: Serenata[];
    ownerSerenatas: Serenata[];
    ownerWorkSerenatas: Serenata[];
    ownerClosureSerenatas: Serenata[];
    invitations: Invitation[];
    setSection: (section: Section, query?: Record<string, string | null | undefined>) => void;
    openClientRequest?: () => void;
    refresh: () => Promise<void>;
};

const SETUP_ICON: Record<string, Icon> = { name: IconId, logo: IconPhoto, cover: IconPhoto, region: IconMapPin, zones: IconMap, services: IconMusic, legal: IconReceipt2 };

const HOW_IT_WORKS: SimpleTask[] = [
    { icon: IconCalendarHeart, title: 'Cuenta para quién es', detail: 'La fecha, el lugar y las canciones' },
    { icon: IconUsersGroup, title: 'Un mariachi te confirma', detail: 'Te avisamos cuando acepte' },
    { icon: IconMusic, title: 'Llega la sorpresa', detail: 'Sigue cada detalle desde aquí' },
];

const IN_PROGRESS = ['payment_pending', 'pending', 'pending_open', 'accepted_pending_group'];

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function byEvent(a: Serenata, b: Serenata) {
    return `${eventDateYmd(a.eventDate) ?? ''}${a.eventTime ?? ''}`.localeCompare(`${eventDateYmd(b.eventDate) ?? ''}${b.eventTime ?? ''}`);
}

/** Inicio del panel: lo de hoy, lo que falta resolver y lo que viene. */
export function HomeView(props: HomeViewProps) {
    const isClient = props.mode === 'client';
    const isOwner = !isClient && props.ownerFeaturesEnabled;
    const { accountUser } = useSerenata();
    const { mariachi, loading: mariachiLoading } = useMyMariachi({ enabled: isOwner });
    const publish = usePublishRequirements(mariachi, isOwner);
    // Sin publicar no llegan solicitudes: lo primero es completar el negocio.
    const settingUp = isOwner && !mariachiLoading && !publish.loading && mariachi?.status !== 'active' && publish.requirements.some((item) => !item.met);
    const fmt = useSerenataPanelFormat(isOwner);
    const timezone = isOwner ? resolveSerenataBusinessTimezone(mariachi) : normalizeTimezone(accountUser?.timezone);
    const today = todayKey(timezone);

    const scheduled = (isOwner ? props.ownerWorkSerenatas : props.serenatas).filter((item) => isUpcomingScheduled(item, timezone)).sort(byEvent);
    const todayCount = scheduled.filter((item) => eventDateYmd(item.eventDate) === today).length;
    const [next, ...later] = scheduled;
    const toClose = isOwner ? props.ownerClosureSerenatas : props.serenatas.filter((item) => needsClosure(item, timezone));
    const listSection: Section = isClient ? 'serenatas' : 'agenda';
    const when = (item: Serenata) => [
        eventDateYmd(item.eventDate) === today ? 'Hoy' : fmt.formatDate(item.eventDate),
        item.eventTime?.slice(0, 5),
    ].filter(Boolean).join(', ');

    const pending: SimpleTask[] = [];
    if (isOwner) {
        for (const item of props.ownerSerenatas) {
            const needsTeam = item.status === 'accepted_pending_group';
            if (!needsTeam && !isOwnerHomePendingMetric(item)) continue;
            pending.push({
                key: item.id,
                icon: needsTeam ? IconUsersGroup : IconBell,
                title: needsTeam ? `Armar el equipo para ${item.recipientName}` : `Responder a ${item.recipientName}`,
                detail: [when(item), item.comuna, item.price ? money(item.price) : null].filter(Boolean).join(', '),
                action: needsTeam ? 'Armar' : 'Revisar',
                onAction: () => props.setSection('solicitudes', needsTeam ? undefined : { filter: 'pending' }),
            });
        }
    } else if (isClient) {
        for (const item of props.serenatas.filter((entry) => IN_PROGRESS.includes(entry.status)).sort(byEvent)) {
            pending.push({ key: item.id, icon: IconClock, title: `Serenata para ${item.recipientName}`, detail: `${when(item)}, ${clientSerenataStatusLabel(item.status).toLowerCase()}`, action: 'Ver', onAction: () => props.setSection('serenatas') });
        }
    } else {
        for (const item of props.invitations.filter((entry) => entry.status === 'invited')) {
            const date = item.eventDate ?? item.groupDate;
            pending.push({
                key: item.id,
                icon: IconUsersGroup,
                title: `${item.groupName} te invitó a tocar`,
                detail: [date ? fmt.formatDate(date) : null, item.eventTime?.slice(0, 5), item.comuna, item.instrument].filter(Boolean).join(', '),
                action: 'Responder',
                onAction: () => props.setSection('invitations'),
            });
        }
    }
    if (toClose.length > 0) {
        pending.push({ key: 'close', icon: IconCheck, title: `${plural(toClose.length, 'serenata', 'serenatas')} por cerrar`, detail: 'Ya pasaron. Márcalas como realizadas o canceladas.', action: 'Cerrar', onAction: () => props.setSection(listSection) });
    }

    // Misma cuenta que Estadísticas: lo ya realizado.
    const month = isOwner ? serenataInsights([...new Map([...props.ownerSerenatas, ...props.ownerWorkSerenatas].map((item) => [item.id, item])).values()], 'month', timezone) : null;
    const hasSerenatas = (isOwner ? [...props.ownerSerenatas, ...props.ownerWorkSerenatas] : props.serenatas).length > 0;
    const headline = todayCount > 0
        ? `Hoy tienes ${plural(todayCount, 'serenata', 'serenatas')}`
        : settingUp && scheduled.length === 0 && pending.length === 0 ? 'Deja listo tu negocio'
        : isClient && scheduled.length === 0 && pending.length === 0 ? '¿A quién sorprendes?' : 'Hoy no tienes serenatas';

    return (
        <PanelHome
            title={headline}
            description={fmtTodayLabel(timezone)}
            actions={isOwner
                ? <PanelHomeAction label="Nueva serenata" onClick={() => props.setSection('agenda', { action: 'create' })} />
                : isClient && props.openClientRequest ? <PanelHomeAction label="Pedir serenata" onClick={props.openClientRequest} /> : null}
        >

            <PanelHomeMain>
                {!isClient && !isOwner && props.profiles.musician ? <MusicianAvailabilityToggle musician={props.profiles.musician} refresh={props.refresh} /> : null}

                {next ? (
                    <PanelSignalCard
                        text
                        title={`Sigue: ${when(next)}`}
                        aside={`${next.duration} min`}
                        value={`Para ${next.recipientName}`}
                        detail={[next.address, next.comuna].filter(Boolean).join(', ')}
                        action={isClient
                            ? { href: panelSectionHref(listSection), label: 'Ver serenata' }
                            : { href: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([next.address, next.comuna].filter(Boolean).join(', '))}`, external: true, icon: IconMapPin, label: 'Cómo llegar' }}
                    />
                ) : isClient ? (
                    <PanelSignalCard
                        text
                        title="Serenatas a domicilio"
                        value="Sorprende a alguien"
                        detail="Elige la fecha, el lugar y las canciones"
                        action={props.openClientRequest ? { onClick: props.openClientRequest, label: 'Pedir una serenata' } : undefined}
                    />
                ) : settingUp ? null : (
                    <PanelSignalCard
                        text
                        title="Lo que viene"
                        value="Agenda libre"
                        detail={isOwner ? 'Aquí aparece tu próxima serenata' : 'Aquí aparece la próxima serenata que aceptes'}
                        action={{ href: panelSectionHref(isOwner ? 'agenda' : 'invitations'), label: isOwner ? 'Abrir la agenda' : 'Ver invitaciones' }}
                    />
                )}

                {settingUp ? (
                    <PanelStart
                        title="Para recibir solicitudes"
                        steps={publish.requirements.map((item) => ({ icon: SETUP_ICON[item.id] ?? IconId, title: item.label, href: item.href ?? panelSectionHref('mi-negocio'), action: 'Completar', done: item.met }))}
                        signal={!next}
                    />
                ) : null}

                {isClient && !hasSerenatas ? <SimpleTaskList title="Cómo funciona" tasks={HOW_IT_WORKS} LinkComponent={Link} /> : null}

                <SimpleTaskList title="Pendientes" tasks={pending} limit={4} seeAll={{ href: panelSectionHref(isOwner ? 'solicitudes' : listSection), label: `Ver los ${pending.length}` }} LinkComponent={Link} />

                {later.length > 0 ? (
                    <SimpleListCard title="Lo que viene" seeAll={{ href: panelSectionHref(listSection), label: 'Ver todas' }} LinkComponent={Link}>
                        {later.slice(0, 5).map((item) => (
                            <li key={item.id} className="simple-row">
                                <Link href={panelSectionHref(listSection)} className="simple-row__main">
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title">Para {item.recipientName}</span>
                                        <span className="simple-row__detail">{[when(item), item.comuna].filter(Boolean).join(', ')}</span>
                                    </span>
                                    {isOwner && item.price ? <span className="font-semibold">{money(item.price)}</span> : null}
                                </Link>
                            </li>
                        ))}
                    </SimpleListCard>
                ) : null}
            </PanelHomeMain>

            {hasSerenatas ? <PanelHomeSide>
                {month ? (
                    <PanelMonthCard
                        month={month}
                        statsHref={panelSectionHref('estadisticas')}
                        metrics={[
                            { key: 'earned', label: 'Ganado', money, lead: true, href: panelSectionHref('finanzas') },
                            { key: 'completed', label: 'Realizadas', unit: ['serenata', 'serenatas'], lead: true, href: panelSectionHref('agenda') },
                            { key: 'average', label: 'Promedio por serenata', money, dashAtZero: true },
                            { key: 'fromApp', label: 'Llegaron por Simple', href: panelSectionHref('solicitudes') },
                            { key: 'rating', label: 'Nota de tus clientes', money: (value) => `${value.toLocaleString('es-CL')} de 5`, dashAtZero: true },
                        ]}
                        links={mariachi?.slug && mariachi.status === 'active' ? [{ href: publicMariachiPath(mariachi.slug), title: 'Ver mi página', detail: mariachi.name }] : []}
                    />
                ) : (
                    <PanelFiguresCard
                        title="Tus serenatas"
                        figures={[
                            { href: panelSectionHref(listSection), label: 'Por venir', value: scheduled.length },
                            { href: panelSectionHref(listSection), label: 'Realizadas', value: props.serenatas.filter((item) => item.status === 'completed').length },
                        ]}
                    />
                )}
            </PanelHomeSide> : (
                <PanelHomeSide>
                    <PanelFiguresCard
                        title="También puedes"
                        figures={[]}
                        links={isClient ? [
                            { href: CLIENT_MARKETPLACE_HREF, title: 'Ver mariachis', detail: 'Precios, fotos y opiniones' },
                            { href: panelSectionHref('guardados'), title: 'Tus guardados', detail: 'Los que marcaste con un corazón' },
                            { href: panelSectionHref('mensajes'), title: 'Mensajes', detail: 'Habla con el mariachi' },
                        ] : isOwner ? [
                            { href: panelSectionHref('agenda'), title: 'Anotar una serenata', detail: 'De alguien que ya te contrató' },
                            { href: panelSectionHref('servicios'), title: 'Tus servicios', detail: 'Duración, músicos y precio' },
                            { href: CLIENT_MARKETPLACE_HREF, title: 'Ver otros mariachis', detail: 'Cómo se presentan' },
                        ] : [
                            { href: panelSectionHref('profile'), title: 'Completar tu perfil', detail: 'Tu instrumento y tus datos' },
                            { href: CLIENT_MARKETPLACE_HREF, title: 'Ver mariachis', detail: 'Los grupos que están tocando' },
                        ]}
                    />
                </PanelHomeSide>
            )}
            {isClient && !hasSerenatas ? <ClientShelf /> : null}
        </PanelHome>
    );
}

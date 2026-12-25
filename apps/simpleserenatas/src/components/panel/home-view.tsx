'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconBell, IconCheck, IconClock, IconId, IconMap, IconMapPin, IconMusic, IconPhoto, IconReceipt2, IconUsersGroup, type Icon } from '@tabler/icons-react';
import { SimpleTaskList } from '@simple/ui/layout';
import { PanelFiguresCard, PanelHome, PanelHomeAction, PanelHomeMain, PanelHomeSide, PanelSignalCard } from '@simple/ui/panel';
import { fmtTodayLabel, normalizeTimezone, todayKey } from '@simple/utils';
import { useSerenata, type Section } from '@/context/serenata-context';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
import { usePublishRequirements } from '@/hooks/use-publish-requirements';
import { useSerenataPanelFormat } from '@/hooks/use-serenata-panel-format';
import type { AppMode } from '@/lib/app-mode';
import { panelSectionHref } from '@/lib/panel-routes';
import { eventDateYmd, isUpcomingScheduled, needsClosure, resolveSerenataBusinessTimezone } from '@/lib/serenata-dates';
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
    ownerUpcomingSerenatas: Serenata[];
    ownerClosureSerenatas: Serenata[];
    invitations: Invitation[];
    setSection: (section: Section, query?: Record<string, string | null | undefined>) => void;
    openClientRequest?: () => void;
    refresh: () => Promise<void>;
};

const SETUP_ICON: Record<string, Icon> = { name: IconId, logo: IconPhoto, cover: IconPhoto, region: IconMapPin, zones: IconMap, services: IconMusic, legal: IconReceipt2 };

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

    const scheduled = (isOwner ? props.ownerUpcomingSerenatas : props.serenatas).filter((item) => isUpcomingScheduled(item, timezone)).sort(byEvent);
    const todayCount = scheduled.filter((item) => eventDateYmd(item.eventDate) === today).length;
    const [next, ...later] = scheduled;
    const toClose = isOwner ? props.ownerClosureSerenatas : props.serenatas.filter((item) => needsClosure(item, timezone));
    const listSection: Section = isClient ? 'serenatas' : 'agenda';
    const secondStat = isOwner
        ? { value: props.ownerSerenatas.filter(isOwnerHomePendingMetric).length, label: 'Pendientes', section: 'solicitudes' as Section }
        : { value: props.serenatas.filter((item) => item.status === 'completed').length, label: 'Realizadas', section: listSection };

    const when = (item: Serenata) => [
        eventDateYmd(item.eventDate) === today ? 'Hoy' : fmt.formatDate(item.eventDate),
        item.eventTime?.slice(0, 5),
    ].filter(Boolean).join(', ');

    const pending: Array<{ key: string; icon: Icon; title: string; detail: string; action: string; onClick: () => void }> = [];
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
                onClick: () => props.setSection('solicitudes', needsTeam ? undefined : { filter: 'pending' }),
            });
        }
    } else if (isClient) {
        for (const item of props.serenatas.filter((entry) => IN_PROGRESS.includes(entry.status)).sort(byEvent)) {
            pending.push({ key: item.id, icon: IconClock, title: `Serenata para ${item.recipientName}`, detail: `${when(item)}, ${clientSerenataStatusLabel(item.status).toLowerCase()}`, action: 'Ver', onClick: () => props.setSection('serenatas') });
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
                onClick: () => props.setSection('invitations'),
            });
        }
    }
    if (toClose.length > 0) {
        pending.push({ key: 'close', icon: IconCheck, title: `${plural(toClose.length, 'serenata', 'serenatas')} por cerrar`, detail: 'Ya pasaron. Márcalas como realizadas o canceladas.', action: 'Cerrar', onClick: () => props.setSection(listSection) });
    }

    const hasSerenatas = (isOwner ? props.ownerSerenatas : props.serenatas).length > 0;
    const headline = todayCount > 0
        ? `Hoy tienes ${plural(todayCount, 'serenata', 'serenatas')}`
        : settingUp && scheduled.length === 0 && pending.length === 0 ? 'Deja listo tu negocio'
        : isClient && scheduled.length === 0 && pending.length === 0 ? '¿A quién sorprendes?' : 'Hoy no tienes serenatas';

    return (
        <PanelHome
            title={headline}
            description={fmtTodayLabel(timezone)}
            actions={isClient && next && props.openClientRequest ? <PanelHomeAction mobile label="Pedir otra serenata" onClick={props.openClientRequest} /> : null}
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
                    <SimpleTaskList
                        LinkComponent={Link}
                        title="Para recibir solicitudes"
                        tasks={publish.requirements.map((item) => ({ icon: SETUP_ICON[item.id] ?? IconId, title: item.label, href: item.href ?? panelSectionHref('mi-negocio'), done: item.met }))}
                    />
                ) : null}

                {pending.length > 0 ? (
                    <HomeList title="Pendientes">
                        {pending.slice(0, 4).map((item) => (
                            <li key={item.key} className="simple-row">
                                <span className="simple-row__main">
                                    <span className="simple-row__icon"><item.icon size={20} aria-hidden /></span>
                                    <span className="min-w-0 flex-1">
                                        <span className="simple-row__title simple-row__title--wrap">{item.title}</span>
                                        <span className="simple-row__detail whitespace-normal!">{item.detail}</span>
                                    </span>
                                </span>
                                <button type="button" onClick={item.onClick} className="simple-chip">{item.action}</button>
                            </li>
                        ))}
                    </HomeList>
                ) : null}

                {later.length > 0 ? (
                    <HomeList title="Después" action={<Link href={panelSectionHref(listSection)} className="text-sm text-(--fg-muted)">Ver todas</Link>}>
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
                    </HomeList>
                ) : null}
            </PanelHomeMain>

            {hasSerenatas ? <PanelHomeSide>
                <PanelFiguresCard
                    title="Tus serenatas"
                    link={isOwner ? { href: panelSectionHref('estadisticas'), label: 'Estadísticas' } : undefined}
                    figures={[
                        { href: panelSectionHref(listSection), label: 'Por venir', value: scheduled.length },
                        { href: panelSectionHref(secondStat.section), label: secondStat.label, value: secondStat.value },
                    ]}
                />
            </PanelHomeSide> : null}
        </PanelHome>
    );
}

function HomeList({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="simple-card px-5 pt-5 pb-2">
            <div className="mb-1 flex items-baseline justify-between gap-3">
                <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
                {action}
            </div>
            <ul>{children}</ul>
        </section>
    );
}

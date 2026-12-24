'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconBell, IconCheck, IconClock, IconMapPin, IconUsersGroup, type Icon } from '@tabler/icons-react';
import { SimpleAction } from '@simple/ui/layout';
import { fmtTodayLabel, normalizeTimezone, todayKey } from '@simple/utils';
import { useSerenata, type Section } from '@/context/serenata-context';
import { useMyMariachi } from '@/hooks/use-my-mariachi';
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
    const { mariachi } = useMyMariachi({ enabled: isOwner });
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

    const headline = todayCount > 0
        ? `Hoy tienes ${plural(todayCount, 'serenata', 'serenatas')}`
        : isClient && scheduled.length === 0 && pending.length === 0 ? '¿A quién sorprendes?' : 'Hoy no tienes serenatas';

    return (
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <header className="mb-2 lg:col-span-3">
                <h1 className="type-page-title">{headline}</h1>
                <p className="mt-2 text-(--fg-muted) first-letter:uppercase">{fmtTodayLabel(timezone)}</p>
            </header>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">
                {!isClient && !isOwner && props.profiles.musician ? <MusicianAvailabilityToggle musician={props.profiles.musician} refresh={props.refresh} /> : null}

                {next ? (
                    <section className="simple-card simple-card--signal p-6" aria-label="Próxima serenata">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                            <p className="font-semibold">Sigue: {when(next)}</p>
                            <p>{next.duration} min</p>
                        </div>
                        <Link href={panelSectionHref(listSection)} className="mt-5 block">
                            <h2 className="type-section-title truncate">Para {next.recipientName}</h2>
                            <p className="mt-1 text-sm">{[next.address, next.comuna].filter(Boolean).join(', ')}</p>
                        </Link>
                        {isClient ? null : (
                            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([next.address, next.comuna].filter(Boolean).join(', '))}`} target="_blank" rel="noopener noreferrer" className="simple-card__button mt-6">
                                <IconMapPin size={20} aria-hidden /> Cómo llegar
                            </a>
                        )}
                    </section>
                ) : null}

                {isClient ? (
                    <SimpleAction onClick={() => props.openClientRequest?.()} disabled={!props.openClientRequest}>Pedir una serenata</SimpleAction>
                ) : !next ? (
                    <SimpleAction href={panelSectionHref(isOwner ? 'agenda' : 'invitations')} LinkComponent={Link}>{isOwner ? 'Abrir la agenda' : 'Ver invitaciones'}</SimpleAction>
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
                                <button type="button" onClick={item.onClick} className="simple-chip simple-chip--ink">{item.action}</button>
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
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                {[
                    { value: scheduled.length, label: 'Por venir', section: listSection },
                    secondStat,
                ].map((stat) => (
                    <Link key={stat.label} href={panelSectionHref(stat.section)} className="simple-stat">
                        <span className="simple-stat__value">{stat.value}</span>
                        <span className="simple-stat__label">{stat.label}</span>
                    </Link>
                ))}
            </div>
        </div>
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

'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { IconPencil, IconPhoto, IconRefresh } from '@tabler/icons-react';
import { fetchAccountPublicProfile, fetchMessageThreads, fmtTodayLabel, getListingCoverUrl, normalizeTimezone, type MessageThread, type PanelListing } from '@simple/utils';
import { SimpleAction, SimpleListCard, SimpleTaskList, type SimpleTask } from '../layout/index.js';
import { PanelPageLoading } from '../panel/panel-loading-frame';
import { PanelFiguresCard, PanelHome, PanelHomeAction, PanelHomeMain, PanelHomeSide, PanelSignalCard, type PanelSignalCardProps } from '../panel/panel-home.js';

const STATUS_DETAIL: Partial<Record<PanelListing['status'], string>> = {
    paused: 'pausada',
    draft: 'borrador',
    sold: 'cerrada',
    archived: 'archivada',
};
const LISTINGS_HREF = '/panel/publicaciones';

function plural(count: number, one: string, many: string) {
    return `${count.toLocaleString('es-CL')} ${count === 1 ? one : many}`;
}

/** Conversaciones donde alguien espera respuesta y la página pública, si ya está publicada. */
function useInterest(vertical: PanelListing['vertical']) {
    const [waiting, setWaiting] = useState<MessageThread[] | null>(null);
    const [publicPage, setPublicPage] = useState<{ href: string; name: string } | null>(null);
    useEffect(() => {
        let active = true;
        void fetchMessageThreads(vertical).then((threads) => {
            if (active) setWaiting(threads.filter((thread) => thread.viewerRole === 'seller' && thread.unreadCount > 0));
        }, () => { if (active) setWaiting([]); });
        void fetchAccountPublicProfile(vertical).then((result) => {
            const profile = result?.profile;
            if (active && profile?.isPublished && profile.slug) setPublicPage({ href: `/perfil/${encodeURIComponent(profile.slug)}`, name: profile.displayName });
        }, () => undefined);
        return () => { active = false; };
    }, [vertical]);
    return { waiting, publicPage };
}

/** Inicio del panel de Autos y Propiedades: primero quién te escribió, después qué falta y cómo van los avisos. */
export function MarketplacePanelHome({ vertical, items, loading, action, emptyTitle, showTeam = false, agent = false, children }: {
    vertical: PanelListing['vertical'];
    items: PanelListing[];
    loading: boolean;
    action: { href: string; label: string };
    /** Título cuando todavía no hay nada publicado. */
    emptyTitle: string;
    /** Muestra el acceso a las personas del equipo. */
    showTeam?: boolean;
    /** Quien trabaja para un equipo no ve estadísticas ni promoción. */
    agent?: boolean;
    /** Va entre el título y los números, p. ej. la elección del primer paso. */
    children?: ReactNode;
}) {
    const { waiting, publicPage } = useInterest(vertical);
    if (loading || waiting === null) return <PanelPageLoading />;

    const statsHref = agent ? LISTINGS_HREF : '/panel/estadisticas';
    const total = (key: 'views' | 'favs' | 'leads') => items.reduce((sum, item) => sum + item[key], 0);
    const views = total('views');
    const active = items.filter((item) => item.status === 'active').length;
    const drafts = items.filter((item) => item.status === 'draft');
    const toRenew = items.filter((item) => item.publicationLifecycle?.state === 'review_required' || item.publicationLifecycle?.state === 'review_expired').length;
    const recent = [...items].filter((item) => item.status !== 'draft').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
    const [lastThread] = [...(waiting)].sort((a, b) => b.lastMessageAt - a.lastMessageAt);

    const title = waiting.length > 0
        ? waiting.length === 1 ? 'Te escribió 1 persona' : `Te escribieron ${waiting.length} personas`
        : items.length === 0
            ? emptyTitle
            : active === 0 ? 'No tienes avisos activos' : `Tienes ${plural(active, 'aviso activo', 'avisos activos')}`;

    // Un solo protagonista: quien espera respuesta, lo que está por ocultarse o cómo te están viendo.
    const signal: PanelSignalCardProps | null = lastThread
        ? {
            text: true,
            title: 'Espera tu respuesta',
            aside: lastThread.lastMessageAgo,
            value: lastThread.counterpart?.name ?? 'Alguien te escribió',
            detail: [lastThread.listing?.title, lastThread.lastMessagePreview].filter(Boolean).join(': '),
            action: { href: '/panel/mensajes', label: 'Responder' },
        }
        : items.length === 0
            ? null
            : toRenew > 0
                ? { title: 'Por renovar', value: plural(toRenew, 'aviso', 'avisos'), detail: 'Confirma que siguen disponibles para que no se oculten', action: { href: LISTINGS_HREF, label: 'Renovar' } }
                : views > 0
                    ? { title: 'Visitas a tus avisos', value: views.toLocaleString('es-CL'), detail: 'Desde que los publicaste', action: agent ? { href: LISTINGS_HREF, label: 'Ver mis avisos' } : { href: '/panel/publicidad', label: 'Conseguir más visitas' } }
                    : { text: true, title: 'Ya estás publicado', value: 'Haz que te encuentren', detail: 'Comparte tus avisos para recibir las primeras visitas', action: agent ? { href: LISTINGS_HREF, label: 'Ver mis avisos' } : { href: '/panel/publicidad', label: 'Promocionar mis avisos' } };

    const pending: SimpleTask[] = [
        ...(toRenew > 0 && lastThread ? [{ icon: IconRefresh, title: `${plural(toRenew, 'aviso', 'avisos')} por renovar`, detail: 'Confirma que siguen disponibles', href: LISTINGS_HREF, action: 'Renovar' }] : []),
        ...drafts.map((item) => ({ key: item.id, icon: IconPencil, title: item.title, detail: 'En borrador, falta publicarlo', href: LISTINGS_HREF, action: 'Terminar' })),
    ];

    return (
        <PanelHome
            title={title}
            description={fmtTodayLabel(normalizeTimezone(null))}
            actions={items.length > 0 ? <PanelHomeAction href={action.href} label="Publicar" /> : null}
        >

            <PanelHomeMain>
                {children}
                {signal ? <PanelSignalCard {...signal} /> : null}
                {items.length === 0 ? <SimpleAction href={action.href} LinkComponent={Link}>{action.label}</SimpleAction> : null}
                <SimpleTaskList title="Pendientes" tasks={pending} limit={3} seeAll={{ href: LISTINGS_HREF, label: `Ver los ${pending.length}` }} LinkComponent={Link} />
                {recent.length > 0 ? (
                    <SimpleListCard title="Tus publicaciones" seeAll={{ href: LISTINGS_HREF, label: 'Ver todas' }} LinkComponent={Link}>
                        {recent.map((item) => {
                            const cover = getListingCoverUrl(item);
                            return (
                                <li key={item.id} className="simple-row" data-done={item.status === 'sold' || item.status === 'archived' || undefined}>
                                    <Link href={LISTINGS_HREF} className="simple-row__main">
                                        <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-(--bg-muted) text-(--fg-muted)">
                                            {cover ? <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : <IconPhoto size={20} aria-hidden />}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="simple-row__title">{item.title}</span>
                                            <span className="simple-row__detail">{[item.price, item.views > 0 ? plural(item.views, 'visita', 'visitas') : null, STATUS_DETAIL[item.status]].filter(Boolean).join(', ')}</span>
                                        </span>
                                    </Link>
                                </li>
                            );
                        })}
                    </SimpleListCard>
                ) : null}
            </PanelHomeMain>

            <PanelHomeSide>
                <PanelFiguresCard
                    title={items.length === 0 ? 'También puedes' : 'Tus avisos'}
                    link={agent || items.length === 0 ? undefined : { href: statsHref, label: 'Estadísticas' }}
                    figures={items.length === 0 ? [] : [
                        { href: LISTINGS_HREF, label: 'Activos', value: active.toLocaleString('es-CL') },
                        { href: statsHref, label: 'Visitas', value: views.toLocaleString('es-CL') },
                        { href: '/panel/contactos', label: 'Interesados', value: total('leads').toLocaleString('es-CL') },
                        { href: statsHref, label: 'Veces guardados', value: total('favs').toLocaleString('es-CL') },
                    ]}
                    links={[
                        ...(items.length === 0 && !agent ? [
                            { href: '/panel/publicaciones?tab=products', title: 'Vender productos', detail: 'Precio, stock y fotos' },
                            { href: '/panel/mi-negocio', title: 'Completar tu perfil', detail: 'Tu nombre, foto y contacto' },
                        ] : []),
                        ...(publicPage ? [{ href: publicPage.href, title: 'Ver mi página', detail: publicPage.name }] : []),
                        ...(showTeam ? [{ href: '/panel/equipo', title: 'Equipo', detail: 'Quién entra y qué puede hacer' }] : []),
                    ]}
                />
            </PanelHomeSide>
        </PanelHome>
    );
}

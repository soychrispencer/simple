'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconPackage, IconPencil, IconPhoto, IconPlus, IconRefresh, IconUserCircle } from '@tabler/icons-react';
import { createPublicListingsClient, fetchAccountPublicProfile, fetchListingInsights, fetchMessageThreads, fmtTodayLabel, getListingCoverUrl, normalizeTimezone, selectRecentPublicListings, syncSavedListingsFromApi, type ListingInsights, type MessageThread, type PanelListing } from '@simple/utils';
import { MediaImage } from '../content/media-image.js';
import { SimpleListCard, SimpleTaskList, type SimpleTask } from '../layout/index.js';
import { PanelPageLoading } from '../panel/panel-loading-frame';
import { PanelFiguresCard, PanelHome, PanelHomeMain, PanelHomeShelf, PanelHomeSide, PanelSignalCard, type PanelFigureLink, type PanelShelfItem, type PanelSignalCardProps } from '../panel/panel-home.js';
import { PanelMonthCard } from '../panel/panel-insights.js';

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

/** Conversaciones con algo nuevo, de lo que vendes o de lo que buscas, y la página pública, si ya está publicada. */
function useInterest(vertical: PanelListing['vertical']) {
    const [waiting, setWaiting] = useState<MessageThread[] | null>(null);
    const [publicPage, setPublicPage] = useState<{ href: string; name: string } | null>(null);
    useEffect(() => {
        let active = true;
        void fetchMessageThreads(vertical).then((threads) => {
            if (active) setWaiting(threads.filter((thread) => thread.unreadCount > 0));
        }, () => { if (active) setWaiting([]); });
        void fetchAccountPublicProfile(vertical).then((result) => {
            const profile = result?.profile;
            if (active && profile?.isPublished && profile.slug) setPublicPage({ href: `/perfil/${encodeURIComponent(profile.slug)}`, name: profile.displayName });
        }, () => undefined);
        return () => { active = false; };
    }, [vertical]);
    return { waiting, publicPage };
}

/** Cómo va el mes. Quien trabaja para un equipo no ve las estadísticas del negocio. */
function useMonth(vertical: PanelListing['vertical'], enabled: boolean) {
    const [month, setMonth] = useState<ListingInsights | null>(null);
    useEffect(() => {
        if (!enabled || (vertical !== 'autos' && vertical !== 'propiedades')) return;
        let active = true;
        void fetchListingInsights(vertical, 'month').then((next) => { if (active) setMonth(next); }, () => undefined);
        return () => { active = false; };
    }, [vertical, enabled]);
    return month;
}

/** Lo que la persona guardó; si aún no guarda nada, lo recién publicado. */
function useDiscover(vertical: PanelListing['vertical'], enabled: boolean, withRecent: boolean, recentHref: string) {
    const [shelf, setShelf] = useState<{ title: string; seeAll: { href: string; label: string }; items: PanelShelfItem[] } | null>(null);
    useEffect(() => {
        if (!enabled) return;
        let active = true;
        void (async () => {
            const saved = await syncSavedListingsFromApi().catch(() => []);
            if (saved.length > 0) {
                if (active) setShelf({
                    title: 'Tus guardados',
                    seeAll: { href: '/panel/mi-cuenta/guardados', label: 'Ver todos' },
                    items: saved.map((item) => ({ id: item.id, href: item.href, title: item.title, detail: item.location, price: item.price, image: item.image ?? item.images?.[0] })),
                });
                return;
            }
            const listings = withRecent ? await createPublicListingsClient(vertical).fetchPublicListings().catch(() => null) : null;
            if (!active || !listings) return;
            setShelf({
                title: 'Recién publicados',
                seeAll: { href: recentHref, label: 'Ver más' },
                items: selectRecentPublicListings(listings, 4).map((item) => ({ id: item.id, href: item.href, title: item.title, detail: item.location, price: item.price, image: item.images[0] })),
            });
        })();
        return () => { active = false; };
    }, [vertical, enabled, withRecent, recentHref]);
    return shelf;
}

/** Inicio del panel de Autos y Propiedades: primero quién te escribió, después qué falta y cómo van los avisos. */
export function MarketplacePanelHome({ vertical, items, loading, action, start, explore, showTeam = false, agent = false }: {
    vertical: PanelListing['vertical'];
    items: PanelListing[];
    loading: boolean;
    action: { href: string; label: string };
    /** Lo que se lee cuando todavía no hay nada publicado: el título y la invitación a publicar. */
    start: { title: string; value: string; detail: string };
    /** Qué se puede buscar en la app. Quien trabaja para una empresa no lo necesita. */
    explore?: PanelFigureLink[];
    /** Muestra el acceso a las personas del equipo. */
    showTeam?: boolean;
    /** Quien trabaja para un equipo no ve estadísticas ni promoción. */
    agent?: boolean;
}) {
    const { waiting, publicPage } = useInterest(vertical);
    const starting = items.length === 0;
    const shelf = useDiscover(vertical, !loading && Boolean(explore?.length), starting, explore?.[0]?.href ?? '/');
    const month = useMonth(vertical, !loading && !agent && !starting);
    if (loading || waiting === null) return <PanelPageLoading />;

    const total = (key: 'views' | 'favs' | 'leads') => items.reduce((sum, item) => sum + item[key], 0);
    const views = total('views');
    const active = items.filter((item) => item.status === 'active').length;
    const drafts = items.filter((item) => item.status === 'draft');
    const toRenew = items.filter((item) => item.publicationLifecycle?.state === 'review_required' || item.publicationLifecycle?.state === 'review_expired').length;
    const recent = [...items].filter((item) => item.status !== 'draft').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
    const [lastThread] = [...(waiting)].sort((a, b) => b.lastMessageAt - a.lastMessageAt);

    const title = waiting.length > 0
        ? waiting.length === 1 ? 'Te escribió 1 persona' : `Te escribieron ${waiting.length} personas`
        : starting
            ? start.title
            : active === 0 ? 'No tienes avisos activos' : `Tienes ${plural(active, 'aviso activo', 'avisos activos')}`;

    // Un solo protagonista: quien espera respuesta, lo que está por ocultarse o cómo te están viendo.
    const signal: PanelSignalCardProps | null = lastThread
        ? {
            text: true,
            title: lastThread.viewerRole === 'seller' ? 'Espera tu respuesta' : 'Te respondieron',
            aside: lastThread.lastMessageAgo,
            value: lastThread.counterpart?.name ?? 'Alguien te escribió',
            detail: [lastThread.listing?.title, lastThread.lastMessagePreview].filter(Boolean).join(': '),
            action: { href: '/panel/mensajes', label: lastThread.viewerRole === 'seller' ? 'Responder' : 'Ver el mensaje' },
        }
        : starting
            ? { text: true, title: 'Tu primer aviso', value: start.value, detail: start.detail, action }
            : toRenew > 0
                ? { title: 'Por renovar', value: plural(toRenew, 'aviso', 'avisos'), detail: 'Confirma que siguen disponibles para que no se oculten', action: { href: LISTINGS_HREF, label: 'Renovar' } }
                : views > 0
                    ? { title: 'Visitas a tus avisos', value: views.toLocaleString('es-CL'), detail: 'Desde que los publicaste', action: agent ? { href: LISTINGS_HREF, label: 'Ver mis avisos' } : { href: '/panel/publicidad', label: 'Conseguir más visitas' } }
                    : { text: true, title: 'Ya estás publicado', value: 'Haz que te encuentren', detail: 'Comparte tus avisos para recibir las primeras visitas', action: agent ? { href: LISTINGS_HREF, label: 'Ver mis avisos' } : { href: '/panel/publicidad', label: 'Promocionar mis avisos' } };

    const pending: SimpleTask[] = [
        ...(toRenew > 0 && lastThread ? [{ icon: IconRefresh, title: `${plural(toRenew, 'aviso', 'avisos')} por renovar`, detail: 'Confirma que siguen disponibles', href: LISTINGS_HREF, action: 'Renovar' }] : []),
        ...drafts.map((item) => ({ key: item.id, icon: IconPencil, title: item.title, detail: 'En borrador, falta publicarlo', href: LISTINGS_HREF, action: 'Terminar' })),
    ];

    const alsoTasks: SimpleTask[] = [
        ...(lastThread ? [{ icon: IconPlus, title: action.label, detail: start.detail, href: action.href }] : []),
        { icon: IconPackage, title: 'Vender productos', detail: 'Precio, stock y fotos', href: '/panel/publicaciones?tab=products' },
        { icon: IconUserCircle, title: 'Completar tu perfil', detail: 'Tu nombre, foto y contacto', href: '/panel/mi-negocio' },
    ];
    const ownLinks: PanelFigureLink[] = [
        ...(publicPage ? [{ href: publicPage.href, title: 'Ver mi página', detail: publicPage.name }] : []),
        ...(showTeam ? [{ href: '/panel/equipo', title: 'Equipo', detail: 'Quién entra y qué puede hacer' }] : []),
        ...(starting && !explore?.length ? [{ href: '/panel/contactos', title: 'Clientes', detail: 'Quién preguntó y qué busca' }] : []),
    ];

    return (
        <PanelHome
            title={title}
            description={fmtTodayLabel(normalizeTimezone(null))}
        >

            <PanelHomeMain>
                {signal ? <PanelSignalCard {...signal} /> : null}
                {starting && !agent ? <SimpleTaskList title="También puedes" tasks={alsoTasks} LinkComponent={Link} /> : null}
                <SimpleTaskList title="Pendientes" tasks={pending} limit={3} seeAll={{ href: LISTINGS_HREF, label: `Ver los ${pending.length}` }} LinkComponent={Link} />
                {recent.length > 0 ? (
                    <SimpleListCard title="Tus publicaciones" seeAll={{ href: LISTINGS_HREF, label: 'Ver todas' }} LinkComponent={Link}>
                        {recent.map((item) => {
                            const cover = getListingCoverUrl(item);
                            return (
                                <li key={item.id} className="simple-row" data-done={item.status === 'sold' || item.status === 'archived' || undefined}>
                                    <Link href={LISTINGS_HREF} className="simple-row__main">
                                        <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-(--bg-muted) text-(--fg-muted)">
                                            {cover ? <MediaImage src={cover} alt="" className="h-full w-full object-cover" /> : <IconPhoto size={20} aria-hidden />}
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
                {starting ? (
                    <>
                        {explore?.length ? <PanelFiguresCard title="Buscar" figures={[]} links={explore} /> : null}
                        {ownLinks.length > 0 ? <PanelFiguresCard title={explore?.length ? 'Tu página' : 'Tu negocio'} figures={[]} links={ownLinks} /> : null}
                    </>
                ) : !agent ? (
                    <PanelMonthCard
                        month={month}
                        statsHref="/panel/estadisticas"
                        metrics={[
                            { key: 'visits', label: 'Visitas', unit: ['visita', 'visitas'], lead: true, href: '/panel/estadisticas' },
                            { key: 'contacts', label: 'Interesados', unit: ['interesado', 'interesados'], lead: true, href: '/panel/contactos' },
                            { key: 'saved', label: 'Veces guardados' },
                            { key: 'contactRate', label: 'De las visitas te escribe', money: (value) => `${value}%`, dashAtZero: true },
                            { key: 'followers', label: 'Seguidores nuevos' },
                        ]}
                        links={ownLinks}
                    />
                ) : (
                    <PanelFiguresCard
                        title="Tus avisos"
                        figures={[
                            { href: LISTINGS_HREF, label: 'Activos', value: active.toLocaleString('es-CL') },
                            { href: LISTINGS_HREF, label: 'Visitas', value: views.toLocaleString('es-CL') },
                            { href: '/panel/contactos', label: 'Interesados', value: total('leads').toLocaleString('es-CL') },
                            { href: LISTINGS_HREF, label: 'Veces guardados', value: total('favs').toLocaleString('es-CL') },
                        ]}
                        links={ownLinks}
                    />
                )}
            </PanelHomeSide>
            {shelf ? <PanelHomeShelf {...shelf} /> : null}
        </PanelHome>
    );
}

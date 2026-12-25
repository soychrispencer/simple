'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconPhoto } from '@tabler/icons-react';
import { fmtTodayLabel, getListingCoverUrl, normalizeTimezone, type PanelListing } from '@simple/utils';
import { SimpleAction, SimpleLoading } from '../layout/index.js';
import { PanelFiguresCard, PanelHome, PanelHomeAction, PanelHomeMain, PanelHomeSide, PanelSignalCard } from '../panel/panel-home.js';

const STATUS_DETAIL: Partial<Record<PanelListing['status'], string>> = {
    paused: 'pausada',
    draft: 'borrador',
    sold: 'cerrada',
    archived: 'archivada',
};

function plural(count: number, one: string, many: string) {
    return `${count.toLocaleString('es-CL')} ${count === 1 ? one : many}`;
}

/** Inicio del panel de Autos y Propiedades: cómo van los avisos, qué falta y la acción principal. */
export function MarketplacePanelHome({ items, loading, action, emptyTitle, showTeam = false, agent = false, children }: {
    items: PanelListing[];
    loading: boolean;
    action: { href: string; label: string };
    /** Título cuando todavía no hay nada publicado. */
    emptyTitle: string;
    /** Muestra el acceso a las personas del equipo. */
    showTeam?: boolean;
    /** Quien trabaja para un equipo no ve estadísticas ni productos. */
    agent?: boolean;
    /** Va entre el título y los números, p. ej. la elección del primer paso. */
    children?: ReactNode;
}) {
    if (loading) return <SimpleLoading />;

    const statsHref = agent ? '/panel/publicaciones' : '/panel/estadisticas';
    const total = (key: 'views' | 'favs' | 'leads') => items.reduce((sum, item) => sum + item[key], 0);
    const views = total('views');
    const contacts = total('leads');
    const active = items.filter((item) => item.status === 'active').length;
    const toRenew = items.filter((item) => item.publicationLifecycle?.state === 'review_required' || item.publicationLifecycle?.state === 'review_expired').length;
    const recent = [...items].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
    const title = items.length === 0
        ? emptyTitle
        : active === 0 ? 'No tienes avisos activos' : `Tienes ${plural(active, 'aviso activo', 'avisos activos')}`;

    return (
        <PanelHome
            title={title}
            description={fmtTodayLabel(normalizeTimezone(null))}
            actions={items.length > 0 ? <PanelHomeAction href={action.href} label="Publicar" /> : null}
        >

            <PanelHomeMain>
                {children}
                {items.length === 0 ? (
                    <SimpleAction href={action.href} LinkComponent={Link}>{action.label}</SimpleAction>
                ) : toRenew > 0 ? (
                    <PanelSignalCard
                        title="Por renovar"
                        value={plural(toRenew, 'aviso', 'avisos')}
                        detail="Confirma que siguen disponibles para que no se oculten"
                        action={{ href: '/panel/publicaciones', label: 'Renovar' }}
                    />
                ) : (
                    <PanelSignalCard
                        text={views === 0}
                        title="Visitas a tus avisos"
                        value={views === 0 ? 'Aún sin visitas' : views.toLocaleString('es-CL')}
                        detail={views === 0 ? 'Buenas fotos y un precio claro ayudan a que te encuentren' : 'Desde que los publicaste'}
                        action={contacts > 0 ? { href: '/panel/contactos', label: 'Ver contactos' } : { href: '/panel/publicaciones', label: 'Revisar mis avisos' }}
                    />
                )}
                {recent.length > 0 ? (
                    <section className="simple-card px-5 pt-5 pb-2">
                        <div className="mb-1 flex items-baseline justify-between gap-3">
                            <h2 className="text-xl font-semibold tracking-tight">Tus publicaciones</h2>
                            <Link href="/panel/publicaciones" className="text-sm text-(--fg-muted)">Ver todas</Link>
                        </div>
                        <ul>
                            {recent.map((item) => {
                                const cover = getListingCoverUrl(item);
                                const status = STATUS_DETAIL[item.status];
                                return (
                                    <li key={item.id} className="simple-row" data-done={item.status === 'sold' || item.status === 'archived' || undefined}>
                                        <Link href="/panel/publicaciones" className="simple-row__main">
                                            <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-(--bg-muted) text-(--fg-muted)">
                                                {cover ? <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" /> : <IconPhoto size={20} aria-hidden />}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="simple-row__title">{item.title}</span>
                                                <span className="simple-row__detail">{[item.price, plural(item.views, 'visita', 'visitas'), status].filter(Boolean).join(', ')}</span>
                                            </span>
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ) : null}
            </PanelHomeMain>

            <PanelHomeSide>
                <PanelFiguresCard
                    title={items.length === 0 ? 'También puedes' : 'Tus avisos'}
                    link={agent || items.length === 0 ? undefined : { href: statsHref, label: 'Estadísticas' }}
                    figures={items.length === 0 ? [] : [
                        ...(toRenew > 0 ? [{ href: statsHref, label: 'Visitas', value: views.toLocaleString('es-CL') }] : []),
                        { href: '/panel/contactos', label: 'Contactos', value: contacts.toLocaleString('es-CL') },
                        { href: statsHref, label: 'Veces guardados', value: total('favs').toLocaleString('es-CL') },
                    ]}
                    links={[
                        ...(agent ? [] : [{ href: '/panel/publicaciones?tab=products', title: items.length === 0 ? 'Vender productos' : 'Productos', detail: 'Precio, stock y fotos' }]),
                        ...(items.length === 0 && !agent ? [{ href: '/panel/mi-negocio', title: 'Completar tu perfil', detail: 'Tu nombre, foto y contacto' }] : []),
                        ...(showTeam ? [{ href: '/panel/equipo', title: 'Equipo', detail: 'Quién entra y qué puede hacer' }] : []),
                    ]}
                />
            </PanelHomeSide>
        </PanelHome>
    );
}

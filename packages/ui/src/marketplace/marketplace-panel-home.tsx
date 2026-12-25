'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { IconArrowRight, IconPhoto, IconRefresh } from '@tabler/icons-react';
import { fmtTodayLabel, getListingCoverUrl, normalizeTimezone, type PanelListing } from '@simple/utils';
import { SimpleAction, SimpleLoading, SimpleStatLink, SimpleTaskList } from '../layout/index.js';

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
        <div className="simple-enter grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3 lg:items-start">
            <header className="mb-2 lg:col-span-3">
                <h1 className="type-page-title">{title}</h1>
                <p className="mt-2 text-(--fg-muted) first-letter:uppercase">{fmtTodayLabel(normalizeTimezone(null))}</p>
            </header>

            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 lg:col-span-2">
                {children}
                {items.length > 0 ? (
                    <Link href={statsHref} className="simple-card simple-card--signal block p-6">
                        <span className="font-semibold">Visitas a tus avisos</span>
                        <span className="mt-2 block text-[2.75rem] leading-none font-semibold tracking-tighter tabular-nums lg:text-[3.5rem]">{views.toLocaleString('es-CL')}</span>
                        <span className="mt-3 block text-sm">{contacts === 0 ? 'Aún sin contactos' : plural(contacts, 'persona te contactó', 'personas te contactaron')}</span>
                    </Link>
                ) : null}
                {toRenew > 0 ? (
                    <SimpleTaskList
                        LinkComponent={Link}
                        title="Pendientes"
                        tasks={[{ icon: IconRefresh, title: plural(toRenew, 'aviso por renovar', 'avisos por renovar'), detail: 'Confirma que siguen disponibles', href: '/panel/publicaciones' }]}
                    />
                ) : null}
                {recent.length > 0 ? (
                    <section className="simple-card px-5 pt-5 pb-2">
                        <div className="mb-1 flex items-baseline justify-between gap-3">
                            <h2 className="text-xl font-semibold tracking-tight">Tus publicaciones</h2>
                            <Link href="/panel/publicaciones" className="simple-link">Ver todas</Link>
                        </div>
                        <ul>
                            {recent.map((item) => {
                                const cover = getListingCoverUrl(item);
                                const status = STATUS_DETAIL[item.status];
                                return (
                                    <li key={item.id} className="simple-row">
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
                <SimpleAction href={action.href} LinkComponent={Link}>{action.label}</SimpleAction>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                <SimpleStatLink LinkComponent={Link} href="/panel/contactos" value={contacts.toLocaleString('es-CL')} label="Contactos" />
                <SimpleStatLink LinkComponent={Link} href={statsHref} value={total('favs').toLocaleString('es-CL')} label="Veces guardados" />
                {agent ? null : <HomeLink href="/panel/publicaciones?tab=products" title="Productos" detail="Precio, stock y fotos" />}
                {showTeam ? <HomeLink href="/panel/equipo" title="Equipo" detail="Quién entra y qué puede hacer" /> : null}
            </div>
        </div>
    );
}

function HomeLink({ href, title, detail }: { href: string; title: string; detail: string }) {
    return (
        <Link href={href} className="simple-card simple-card--small col-span-2 flex items-center justify-between gap-3 p-5 lg:col-span-1">
            <span className="min-w-0"><span className="block font-semibold">{title}</span><span className="block truncate text-sm text-(--fg-muted)">{detail}</span></span>
            <IconArrowRight size={20} className="shrink-0" aria-hidden />
        </Link>
    );
}

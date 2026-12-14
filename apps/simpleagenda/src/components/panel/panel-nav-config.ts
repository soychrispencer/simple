import {
    IconLayoutDashboard,
    IconCalendarEvent,
    IconUsers,
    IconMessageCircle,
    IconCash,
    IconWorld,
    IconListDetails,
    IconClock,
    IconSettings,
    IconSpeakerphone,
    IconSparkles,
    type Icon,
} from '@tabler/icons-react';

export type PanelNavItem = {
    href: string;
    label: string;
    icon: Icon;
    badge?: string;
    section?: string;
    sectionHidden?: boolean;
    /** Falta completar algo aquí para recibir reservas. */
    attention?: boolean;
};

const BUSINESS = 'Negocio';
const SETTINGS = 'settings';

/**
 * Arriba lo de todos los días (sin título), luego "Negocio" en el orden en que se arma
 * (qué ofreces → cuándo y dónde → cómo te ven) y Configuración al final, aparte.
 * Tu cuenta vive dentro de Configuración (bloque «Tu cuenta»); tu foto lleva directo ahí.
 */
function buildBaseItems(clientsLabel: string): PanelNavItem[] {
    return [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/agenda', label: 'Agenda', icon: IconCalendarEvent },
        { href: '/panel/clientes', label: clientsLabel, icon: IconUsers },
        { href: '/panel/mensajes', label: 'Mensajes', icon: IconMessageCircle },
        { href: '/panel/cobros', label: 'Cobros', icon: IconCash },
        { href: '/panel/mis-servicios', label: 'Servicios', icon: IconListDetails, section: BUSINESS },
        { href: '/panel/disponibilidad', label: 'Disponibilidad', icon: IconClock, section: BUSINESS },
        { href: '/panel/mi-pagina', label: 'Mi página', icon: IconWorld, section: BUSINESS },
        { href: '/panel/publicidad', label: 'Publicidad', icon: IconSpeakerphone, section: BUSINESS, badge: 'Nuevo' },
        { href: '/panel/novedades', label: 'Novedades', icon: IconSparkles, section: SETTINGS, sectionHidden: true },
        { href: '/panel/configuracion', label: 'Configuración', icon: IconSettings, section: SETTINGS, sectionHidden: true },
    ];
}

/** Marca con un punto la sección donde se completa cada paso pendiente de la guía. */
export function withSetupAttention(items: PanelNavItem[], pendingStepHrefs: string[]): PanelNavItem[] {
    const flagged = new Set<string>();
    for (const stepHref of pendingStepHrefs) {
        const path = stepHref.split('#')[0]?.split('?')[0] ?? stepHref;
        const owner = items
            .filter((item) => item.href !== '/panel' && matches(path, item.href))
            .sort((a, b) => b.href.length - a.href.length)[0];
        if (owner) flagged.add(owner.href);
    }
    return items.map((item) => (flagged.has(item.href) ? { ...item, attention: true } : item));
}

/** Avisa en el menú que hay novedades sin leer. */
export function withUnreadNews(items: PanelNavItem[], hasUnread: boolean): PanelNavItem[] {
    return hasUnread ? items.map((item) => (item.href === '/panel/novedades' ? { ...item, badge: 'Nuevo' } : item)) : items;
}

export function getPanelNavItems(
    clientsLabel = 'Clientes',
    accountRole?: string | null,
    isPersonalAccount = true,
): PanelNavItem[] {
    const items = buildBaseItems(clientsLabel);
    if (isPersonalAccount || accountRole !== 'agent') return items;

    const agentWorkItems = new Set([
        '/panel',
        '/panel/agenda',
        '/panel/clientes',
        '/panel/mensajes',
        '/panel/mi-pagina',
        '/panel/novedades',
    ]);
    return items.filter((item) => agentWorkItems.has(item.href));
}

function matches(pathname: string, path: string): boolean {
    return pathname === path || pathname.startsWith(`${path}/`);
}

export function isPanelNavActive(pathname: string, href: string): boolean {
    if (href === '/panel') return pathname === '/panel' || matches(pathname, '/panel/analytics');
    if (href === '/panel/configuracion') {
        return matches(pathname, '/panel/configuracion')
            || matches(pathname, '/panel/mi-negocio')
            || matches(pathname, '/panel/mi-cuenta');
    }
    return matches(pathname, href);
}

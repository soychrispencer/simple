import {
    IconCalendarEvent,
    IconLayoutDashboard,
    IconMail,
    IconQrcode,
    IconReceipt,
    IconSettings,
    IconStar,
    IconTag,
    IconUsers,
    type Icon,
} from '@tabler/icons-react';

export type TicketsPanelNavItem = {
    href: string;
    label: string;
    icon: Icon;
    badge?: string;
    section?: string;
    sectionHidden?: boolean;
    attention?: boolean;
};

const BUSINESS = 'Negocio';
const SETTINGS = 'settings';

export function getTicketsPanelNavItems(): TicketsPanelNavItem[] {
    return [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/eventos', label: 'Eventos', icon: IconCalendarEvent },
        { href: '/panel/ventas', label: 'Ventas', icon: IconReceipt },
        { href: '/panel/asistentes', label: 'Asistentes', icon: IconUsers },
        { href: '/panel/accesos', label: 'Puerta', icon: IconQrcode },
        { href: '/panel/promociones', label: 'Promociones', icon: IconTag, section: BUSINESS },
        { href: '/panel/mensajes', label: 'Mensajes', icon: IconMail, section: BUSINESS },
        { href: '/panel/opiniones', label: 'Opiniones', icon: IconStar, section: BUSINESS },
        { href: '/panel/configuracion', label: 'Configuración', icon: IconSettings, section: SETTINGS, sectionHidden: true },
    ];
}

function matches(pathname: string, path: string): boolean {
    return pathname === path || pathname.startsWith(`${path}/`);
}

export function withTicketsSetupAttention(
    items: TicketsPanelNavItem[],
    pendingStepHrefs: string[],
): TicketsPanelNavItem[] {
    const flagged = new Set<string>();
    for (const stepHref of pendingStepHrefs) {
        const path = stepHref.split('#')[0]?.split('?')[0] ?? stepHref;
        const owner = items
            .filter((item) => item.href !== '/panel' && isTicketsPanelNavActive(path, item.href))
            .sort((a, b) => b.href.length - a.href.length)[0];
        if (owner) flagged.add(owner.href);
    }
    return items.map((item) => (flagged.has(item.href) ? { ...item, attention: true } : item));
}

export function isTicketsPanelNavActive(pathname: string, href: string): boolean {
    if (href === '/panel') return pathname === '/panel';
    if (href === '/panel/ventas') {
        return ['/panel/ventas', '/panel/reportes', '/panel/devoluciones', '/panel/tarjetas'].some((path) => matches(pathname, path));
    }
    if (href === '/panel/configuracion') {
        return (
            matches(pathname, '/panel/configuracion')
            || matches(pathname, '/panel/equipo')
            || matches(pathname, '/panel/planes')
            || matches(pathname, '/panel/desarrolladores')
            || matches(pathname, '/panel/mi-cuenta')
        );
    }
    return matches(pathname, href);
}

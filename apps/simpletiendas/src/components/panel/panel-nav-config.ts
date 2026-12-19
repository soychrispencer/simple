import {
    IconChartBar,
    IconFolders,
    IconHeart,
    IconLayoutDashboard,
    IconMessageQuestion,
    IconPackage,
    IconQrcode,
    IconReceipt2,
    IconSettings,
    IconShoppingBag,
    IconStar,
    IconTicket,
    type Icon,
} from '@tabler/icons-react';

export type TiendasPanelNavItem = {
    href: string;
    label: string;
    icon: Icon;
    badge?: string;
    section?: string;
    sectionHidden?: boolean;
    attention?: boolean;
};

const GROWTH = 'Vitrina y crecimiento';
const BUYER = 'Comprador';
const SETTINGS = 'settings';

export function getTiendasPanelNavItems(): TiendasPanelNavItem[] {
    return [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/productos', label: 'Catálogo', icon: IconPackage },
        { href: '/panel/pedidos', label: 'Ventas', icon: IconReceipt2 },
        { href: '/panel/preguntas', label: 'Preguntas', icon: IconMessageQuestion },
        { href: '/panel/estadisticas', label: 'Estadísticas', icon: IconChartBar },
        { href: '/panel/colecciones', label: 'Colecciones', icon: IconFolders, section: GROWTH },
        { href: '/panel/cupones', label: 'Cupones', icon: IconTicket, section: GROWTH },
        { href: '/panel/resenas', label: 'Reseñas', icon: IconStar, section: GROWTH },
        { href: '/panel/difusion', label: 'Difusión y QR', icon: IconQrcode, section: GROWTH },
        { href: '/panel/compras', label: 'Mis compras', icon: IconShoppingBag, section: BUYER },
        { href: '/panel/guardados', label: 'Guardados', icon: IconHeart, section: BUYER },
        {
            href: '/panel/mi-tienda',
            label: 'Configuración',
            icon: IconSettings,
            section: SETTINGS,
            sectionHidden: true,
        },
    ];
}

function matches(pathname: string, path: string): boolean {
    return pathname === path || pathname.startsWith(`${path}/`);
}

export function isTiendasPanelNavActive(pathname: string, href: string): boolean {
    if (href === '/panel') return pathname === '/panel';
    if (href === '/panel/productos') {
        return matches(pathname, '/panel/productos') || matches(pathname, '/panel/publicar');
    }
    if (href === '/panel/mi-tienda') {
        return (
            matches(pathname, '/panel/mi-tienda')
            || matches(pathname, '/panel/planes')
            || matches(pathname, '/panel/mi-cuenta')
        );
    }
    return matches(pathname, href);
}

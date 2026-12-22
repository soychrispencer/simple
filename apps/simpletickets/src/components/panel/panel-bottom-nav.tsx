'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    IconCalendarEvent,
    IconLayoutDashboard,
    IconPlus,
    IconQrcode,
} from '@tabler/icons-react';
import { PanelBottomNav as SharedPanelBottomNav, openPanelMobileMenu } from '@simple/ui/panel';
import { applyBottomNavPrimaryHighlight } from '@simple/ui/layout';
import { isTicketsPanelNavActive } from '@/components/panel/panel-nav-config';

const BOTTOM_NAV_HREFS = ['/panel', '/panel/eventos', '/panel/accesos'];

export function TicketsPanelBottomNav() {
    const pathname = usePathname() ?? '';
    const primaryHref = '/panel/eventos/nuevo';

    const items = [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/eventos', label: 'Eventos', icon: IconCalendarEvent },
        { href: primaryHref, label: 'Nuevo', icon: IconPlus },
        { href: '/panel/accesos', label: 'Puerta', icon: IconQrcode },
    ];

    const navItems = applyBottomNavPrimaryHighlight(
        items.map((item) => ({
            ...item,
            active: isTicketsPanelNavActive(pathname, item.href),
        })),
        primaryHref,
    );

    const moreActive =
        pathname.startsWith('/panel') &&
        !BOTTOM_NAV_HREFS.some((href) => isTicketsPanelNavActive(pathname, href));

    return (
        <SharedPanelBottomNav
            items={navItems}
            LinkComponent={Link}
            highlightStyle={{ boxShadow: '0 0 0 1px var(--accent-ink)' }}
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={moreActive}
        />
    );
}

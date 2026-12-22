'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    IconLayoutDashboard,
    IconPackage,
    IconPlus,
    IconReceipt2,
} from '@tabler/icons-react';
import { PanelBottomNav as SharedPanelBottomNav, openPanelMobileMenu } from '@simple/ui/panel';
import { applyBottomNavPrimaryHighlight } from '@simple/ui/layout';
import { isTiendasPanelNavActive } from '@/components/panel/panel-nav-config';

const BOTTOM_NAV_HREFS = ['/panel', '/panel/productos', '/panel/pedidos'];

export function TiendasPanelBottomNav() {
    const pathname = usePathname() ?? '';
    const primaryHref = '/panel/publicar';

    const items = [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/productos', label: 'Catálogo', icon: IconPackage },
        { href: primaryHref, label: 'Publicar', icon: IconPlus },
        { href: '/panel/pedidos', label: 'Ventas', icon: IconReceipt2 },
    ];

    const navItems = applyBottomNavPrimaryHighlight(
        items.map((item) => ({
            ...item,
            active: isTiendasPanelNavActive(pathname, item.href),
        })),
        primaryHref,
    );

    const moreActive =
        pathname.startsWith('/panel')
        && !BOTTOM_NAV_HREFS.some((href) => isTiendasPanelNavActive(pathname, href));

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

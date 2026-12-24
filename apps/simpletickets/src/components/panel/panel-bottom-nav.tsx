'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconCalendarEvent, IconHome, IconQrcode, IconReceipt2 } from '@tabler/icons-react';
import { SimpleBar } from '@simple/ui/layout';
import { openPanelMobileMenu } from '@simple/ui/panel';
import { isTicketsPanelNavActive } from '@/components/panel/panel-nav-config';

const ITEMS = [
    { href: '/panel', label: 'Inicio', icon: IconHome },
    { href: '/panel/eventos', label: 'Eventos', icon: IconCalendarEvent },
    { href: '/panel/accesos', label: 'Puerta', icon: IconQrcode },
    { href: '/panel/ventas', label: 'Ventas', icon: IconReceipt2 },
];

export function TicketsPanelBottomNav() {
    const pathname = usePathname() ?? '';
    const items = ITEMS.map((item) => ({ ...item, active: isTicketsPanelNavActive(pathname, item.href) }));
    return (
        <SimpleBar
            items={items}
            LinkComponent={Link}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={!items.some((item) => item.active)}
        />
    );
}

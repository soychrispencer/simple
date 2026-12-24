'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconHome, IconPackage, IconPlus, IconReceipt2 } from '@tabler/icons-react';
import { SimpleBar } from '@simple/ui/layout';
import { openPanelMobileMenu } from '@simple/ui/panel';
import { isTiendasPanelNavActive } from '@/components/panel/panel-nav-config';

const ITEMS = [
    { href: '/panel', label: 'Inicio', icon: IconHome },
    { href: '/panel/productos', label: 'Catálogo', icon: IconPackage },
    { href: '/panel/publicar', label: 'Publicar', icon: IconPlus },
    { href: '/panel/pedidos', label: 'Ventas', icon: IconReceipt2 },
];

export function TiendasPanelBottomNav({ pendingOrders = 0 }: { pendingOrders?: number }) {
    const pathname = usePathname() ?? '';
    const publishing = pathname.startsWith('/panel/publicar');
    const items = ITEMS.map((item) => ({
        ...item,
        // Publicar tiene su lugar propio, aunque en el menú sea parte del catálogo.
        active: item.href === '/panel/publicar' ? publishing : !publishing && isTiendasPanelNavActive(pathname, item.href),
        count: item.href === '/panel/pedidos' ? pendingOrders : 0,
    }));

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

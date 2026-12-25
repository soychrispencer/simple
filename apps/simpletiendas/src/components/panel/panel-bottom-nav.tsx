'use client';

import { usePathname } from 'next/navigation';
import { IconPlus } from '@tabler/icons-react';
import { PanelBottomNav, panelBarItem } from '@simple/ui/panel';
import { isTiendasPanelNavActive } from '@/components/panel/panel-nav-config';

export function TiendasPanelBottomNav({ pendingOrders = 0 }: { pendingOrders?: number }) {
    const pathname = usePathname() ?? '';
    // Publicar tiene su lugar propio, aunque en el menú sea parte del catálogo.
    const publishing = pathname.startsWith('/panel/publicar');
    const place = (href: string, label: string) => ({ href, label, active: !publishing && isTiendasPanelNavActive(pathname, href) });

    return (
        <PanelBottomNav
            items={[
                panelBarItem('inicio', place('/panel', 'Inicio')),
                panelBarItem('catalogo', place('/panel/productos', 'Catálogo')),
                { href: '/panel/publicar', label: 'Publicar', icon: IconPlus, active: publishing },
                panelBarItem('pedidos', { ...place('/panel/pedidos', 'Pedidos'), count: pendingOrders }),
            ]}
        />
    );
}

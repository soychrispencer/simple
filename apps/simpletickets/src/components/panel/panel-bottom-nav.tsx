'use client';

import { usePathname } from 'next/navigation';
import { PanelBottomNav, panelBarItem } from '@simple/ui/panel';
import { isTicketsPanelNavActive } from '@/components/panel/panel-nav-config';

export function TicketsPanelBottomNav() {
    const pathname = usePathname() ?? '';
    const place = (href: string, label: string) => ({ href, label, active: isTicketsPanelNavActive(pathname, href) });
    return (
        <PanelBottomNav
            items={[
                panelBarItem('inicio', place('/panel', 'Inicio')),
                panelBarItem('eventos', place('/panel/eventos', 'Eventos')),
                panelBarItem('puerta', place('/panel/accesos', 'Puerta')),
                panelBarItem('finanzas', place('/panel/ventas', 'Finanzas')),
            ]}
        />
    );
}

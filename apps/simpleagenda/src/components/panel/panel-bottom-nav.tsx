'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconCalendar, IconHome, IconPlus, IconUsers } from '@tabler/icons-react';
import { openPanelMobileMenu } from '@simple/ui/panel';
import { SimpleBar } from '@simple/ui/layout';
import { isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

const BAR_HREFS = ['/panel', '/panel/agenda', '/panel/clientes'];

export function PanelBottomNav() {
    const pathname = usePathname() ?? '';
    const vocab = useAgendaVocab();
    const isActive = (href: string) => isPanelNavActive(pathname, href);

    return (
        <SimpleBar
            items={[
                { href: '/panel', label: 'Inicio', icon: IconHome, active: isActive('/panel') },
                { href: '/panel/agenda', label: 'Agenda', icon: IconCalendar, active: isActive('/panel/agenda') },
                { href: '/panel/agenda?nueva=1', label: 'Nueva', icon: IconPlus },
                { href: '/panel/clientes', label: vocab.Clients, icon: IconUsers, active: isActive('/panel/clientes') },
            ]}
            LinkComponent={Link}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            // «Más» queda marcado en las secciones que no están abajo (Mensajes, Cobros, Mi página…).
            moreActive={!BAR_HREFS.some(isActive)}
        />
    );
}

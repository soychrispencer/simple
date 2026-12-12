'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    IconLayoutDashboard,
    IconCalendar,
    IconUsers,
    IconPlus,
} from '@tabler/icons-react';
import { PanelBottomNav as SharedPanelBottomNav, openPanelMobileMenu } from '@simple/ui/panel';
import { applyBottomNavPrimaryHighlight } from '@simple/ui/layout';
import { isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

const BOTTOM_NAV_HREFS = ['/panel', '/panel/agenda', '/panel/clientes'];

export function PanelBottomNav() {
    const pathname = usePathname() ?? '';
    const vocab = useAgendaVocab();

    const primaryHref = '/panel/agenda?nueva=1';

    const items = [
        { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
        { href: '/panel/agenda', label: 'Agenda', icon: IconCalendar },
        { href: primaryHref, label: 'Nueva', icon: IconPlus },
        { href: '/panel/clientes', label: vocab.Clients, icon: IconUsers },
    ];

    const navItems = applyBottomNavPrimaryHighlight(
        items.map((item) => ({
            ...item,
            active: isPanelNavActive(pathname, item.href),
        })),
        primaryHref,
    );
    // "Más" queda marcado cuando estás en una sección que no está abajo (Mensajes, Cobros, Mi página…).
    const moreActive = pathname.startsWith('/panel') && !BOTTOM_NAV_HREFS.some((href) => isPanelNavActive(pathname, href));

    return (
        <div className="agenda-panel-quick-action">
            <SharedPanelBottomNav
                items={navItems}
                LinkComponent={Link}
                highlightStyle={{ boxShadow: '0 0 0 1px var(--accent-ink)' }}
                onMoreClick={() => openPanelMobileMenu()}
                moreActive={moreActive}
            />
        </div>
    );
}

'use client';

import { useCallback } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { getTicketsPanelNavItems, isTicketsPanelNavActive } from '@/components/panel/panel-nav-config';
import { fetchTicketsNotifications } from '@/lib/notifications';

const PUBLIC_LINKS = [
    { href: '/', label: 'Eventos' },
    { href: '/mis-entradas', label: 'Mis entradas' },
    { href: '/organizadores', label: 'Organiza un evento' },
];

export function Header() {
    const getItems = useCallback(() => getTicketsPanelNavItems(), []);

    return (
        <MarketplaceHeader
            brandAppId="simpletickets"
            appSwitcher
            desktopNavigationAt="lg"
            publicLinks={PUBLIC_LINKS}
            getPanelNavItems={getItems}
            isPanelNavActive={isTicketsPanelNavActive}
            fetchPanelNotifications={fetchTicketsNotifications}
            primaryActionLabel="Crear evento"
            primaryActionHref="/panel/eventos/nuevo"
            primaryActionIcon={IconPlus}
        />
    );
}

'use client';

import { useCallback } from 'react';
import { IconPlus } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { getTicketsPanelNavItems, isTicketsPanelNavActive } from '@/components/panel/panel-nav-config';

export function Header({ variant = 'site' }: { variant?: 'site' | 'panel' } = {}) {
    const getItems = useCallback(() => getTicketsPanelNavItems(), []);

    const publicLinks = variant === 'panel'
        ? []
        : [
            { href: '/#eventos', label: 'Eventos' },
            { href: '/mis-entradas', label: 'Mis entradas' },
            { href: '/#ahorro', label: 'Sin comisiones' },
            { href: '/#planes', label: 'Planes' },
            { href: '/panel', label: 'Soy organizador' },
        ];

    return (
        <MarketplaceHeader
            brandAppId="simpletickets"
            publicLinks={publicLinks}
            getPanelNavItems={getItems}
            isPanelNavActive={isTicketsPanelNavActive}
            fetchPanelNotifications={async () => []}
            primaryActionLabel="Crear evento"
            primaryActionHref="/panel/eventos/nuevo"
            primaryActionIcon={IconPlus}
            guestRegisterLabel="Crear evento"
            desktopNavigationAt="lg"
        />
    );
}

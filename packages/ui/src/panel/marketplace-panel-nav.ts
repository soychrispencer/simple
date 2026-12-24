'use client';

import type { ComponentType } from 'react';
import {
    IconLayoutDashboard,
    IconChartBar,
    IconCash,
    IconListDetails,
    IconRocket,
    IconMessageCircle,
    IconBuildingStore,
    IconAddressBook,
} from '@tabler/icons-react';
import { isMarketplaceLaunchMode } from '@simple/utils';
import type { PanelAccountKind } from './business-setup';
import { cleanPanelPath } from './resolve-active-nav';

type MarketplacePanelVisibility = 'all' | 'admin_plus' | 'professional_plus';

export type MarketplacePanelNavItem = {
    href: string;
    label: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    visibility?: MarketplacePanelVisibility;
    badge?: string;
    section?: string;
};

const BUSINESS = 'Negocio';

/** Menú del panel de Autos y Propiedades: mismo esqueleto que el resto de Simple. Mi cuenta se abre desde tu foto (y "Más" en el celular). */
const PANEL_NAV_ITEMS: MarketplacePanelNavItem[] = [
    { href: '/panel', label: 'Inicio', icon: IconLayoutDashboard },
    { href: '/panel/publicaciones', label: 'Publicaciones', icon: IconListDetails },
    { href: '/panel/contactos', label: 'Contactos', icon: IconAddressBook },
    { href: '/panel/mensajes', label: 'Mensajes', icon: IconMessageCircle },
    { href: '/panel/finanzas', label: 'Finanzas', icon: IconCash, visibility: 'admin_plus' },
    { href: '/panel/mi-negocio', label: 'Mi negocio', icon: IconBuildingStore, section: BUSINESS },
    { href: '/panel/publicidad', label: 'Publicidad', icon: IconRocket, section: BUSINESS },
    { href: '/panel/estadisticas', label: 'Estadísticas', icon: IconChartBar, visibility: 'professional_plus', section: BUSINESS },
];

function canSee(
    itemVisibility: MarketplacePanelVisibility | undefined,
    accountRole: string | null,
    isPersonalAccount: boolean,
    accountKind: PanelAccountKind | null,
): boolean {
    const isCompanyAgent = !isPersonalAccount && accountRole === 'agent';
    if (!itemVisibility || itemVisibility === 'all') return true;
    if (isCompanyAgent) return false;
    if (isMarketplaceLaunchMode()) return true;

    if (itemVisibility === 'admin_plus') {
        return !isPersonalAccount && (accountRole === 'owner' || accountRole === 'admin');
    }

    return (isPersonalAccount && accountKind === 'independent')
        || (!isPersonalAccount && (accountRole === 'owner' || accountRole === 'admin'));
}

export function getMarketplacePanelNavItems(
    accountRole: string | null = null,
    isPersonalAccount = true,
    accountKind: PanelAccountKind | null = null,
): MarketplacePanelNavItem[] {
    const isCompanyAgent = !isPersonalAccount && accountRole === 'agent';
    const agentWorkItems = new Set([
        '/panel',
        '/panel/publicaciones',
        '/panel/contactos',
        '/panel/mensajes',
    ]);
    const visibleItems = isCompanyAgent
        ? PANEL_NAV_ITEMS.filter((item) => agentWorkItems.has(item.href))
        : PANEL_NAV_ITEMS;

    return visibleItems.filter((item) => canSee(
        item.visibility,
        accountRole,
        isPersonalAccount,
        accountKind,
    ));
}

export function isMarketplacePanelNavActive(pathname: string, href: string): boolean {
    const path = cleanPanelPath(href);
    if (path === '/panel') return pathname === '/panel';
    return pathname === path || pathname.startsWith(`${path}/`);
}

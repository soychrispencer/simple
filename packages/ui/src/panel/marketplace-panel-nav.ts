'use client';

import type { ComponentType } from 'react';
import {
    IconHome,
    IconChartBar,
    IconListDetails,
    IconSpeakerphone,
    IconMessageCircle,
    IconAddressBook,
    IconSettings,
} from '@tabler/icons-react';
import { isMarketplaceLaunchMode } from '@simple/utils';
import type { PanelAccountKind } from './business-setup';
import { cleanPanelPath } from './resolve-active-nav';

type MarketplacePanelVisibility = 'all' | 'professional_plus';

export type MarketplacePanelNavItem = {
    href: string;
    label: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    visibility?: MarketplacePanelVisibility;
    badge?: string;
    section?: string;
    /** Va aparte, al final del menú. */
    sectionHidden?: boolean;
};

const BUSINESS = 'Negocio';

/**
 * Menú de Autos y Propiedades, en el orden de todas las apps: inicio, trabajo diario, clientes, mensajes,
 * dinero, lo que ofreces, promoción, estadísticas y Configuración (tu negocio y tu cuenta).
 */
const PANEL_NAV_ITEMS: MarketplacePanelNavItem[] = [
    { href: '/panel', label: 'Inicio', icon: IconHome },
    { href: '/panel/publicaciones', label: 'Publicaciones', icon: IconListDetails },
    { href: '/panel/contactos', label: 'Contactos', icon: IconAddressBook },
    { href: '/panel/mensajes', label: 'Mensajes', icon: IconMessageCircle },
    { href: '/panel/publicidad', label: 'Publicidad', icon: IconSpeakerphone, section: BUSINESS },
    { href: '/panel/estadisticas', label: 'Estadísticas', icon: IconChartBar, visibility: 'professional_plus', section: BUSINESS },
    { href: '/panel/mi-negocio', label: 'Configuración', icon: IconSettings, section: 'settings', sectionHidden: true },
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
        '/panel/mi-negocio',
    ]);
    const visibleItems = isCompanyAgent
        // Quien trabaja en un equipo configura solo su cuenta.
        ? PANEL_NAV_ITEMS.filter((item) => agentWorkItems.has(item.href))
            .map((item) => (item.href === '/panel/mi-negocio' ? { ...item, href: '/panel/mi-cuenta' } : item))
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
    if (path === '/panel/mi-cuenta' || path === '/panel/mi-negocio') return /^\/panel\/mi-(cuenta|negocio)(\/|$)/.test(pathname);
    return pathname === path || pathname.startsWith(`${path}/`);
}

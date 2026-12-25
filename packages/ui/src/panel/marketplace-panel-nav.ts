'use client';

import { isMarketplaceLaunchMode } from '@simple/utils';
import type { PanelAccountKind } from './business-setup';
import { buildPanelNav, createPanelMatcher, type PanelSectionId, type PanelTreeItem } from './panel-tree';

type MarketplacePanelVisibility = 'all' | 'professional_plus';

export type MarketplacePanelNavItem = PanelTreeItem;

/** Menú de Autos y Propiedades. Nombres, íconos y orden vienen del árbol común (`panel-tree`). */
const PANEL_NAV_ITEMS = buildPanelNav([
    { id: 'inicio', href: '/panel' },
    { id: 'publicaciones', href: '/panel/publicaciones' },
    { id: 'clientes', href: '/panel/contactos' },
    { id: 'mensajes', href: '/panel/mensajes' },
    { id: 'promocion', href: '/panel/publicidad' },
    { id: 'estadisticas', href: '/panel/estadisticas' },
    { id: 'mi-negocio', href: '/panel/mi-negocio' },
    { id: 'configuracion', href: '/panel/mi-cuenta' },
]);

/** Secciones que dependen del tipo de cuenta. */
const VISIBILITY: Partial<Record<PanelSectionId, MarketplacePanelVisibility>> = { estadisticas: 'professional_plus' };

/** Quien trabaja en un equipo atiende lo suyo; el negocio lo administra el dueño. */
const AGENT_SECTIONS = new Set<PanelSectionId>(['inicio', 'publicaciones', 'clientes', 'mensajes', 'configuracion']);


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
    const visibleItems = isCompanyAgent ? PANEL_NAV_ITEMS.filter((item) => AGENT_SECTIONS.has(item.id)) : PANEL_NAV_ITEMS;

    return visibleItems.filter((item) => canSee(
        VISIBILITY[item.id],
        accountRole,
        isPersonalAccount,
        accountKind,
    ));
}

export const isMarketplacePanelNavActive = createPanelMatcher({
    ...Object.fromEntries(PANEL_NAV_ITEMS.map((item) => [item.href, []])),
    '/panel/mi-negocio': ['/panel/equipo'],
});

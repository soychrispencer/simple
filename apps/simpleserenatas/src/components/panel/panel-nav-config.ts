'use client';

import type { ComponentType } from 'react';
import { buildPanelNav, panelSectionIcon, type PanelSectionId, type PanelTreeItem } from '@simple/ui/panel';
import { serenatasApi, type Profiles } from '@/lib/serenatas-api';
import { CLIENT_MARKETPLACE_HREF, isClientMarketplaceHref } from '@/lib/client-marketplace';
import {
    type AppMode,
    type SerenataRole,
    ownerFeaturesEnabled,
    resolveActiveSerenataRole,
} from '@/lib/app-mode';
import { type Section } from '@/context/serenata-context';
import { panelSectionHref, sectionFromPanelPath } from '@/lib/panel-routes';
import { type MarketplacePanelNavItem, type PanelNotification } from '@simple/marketplace-header';
import { fetchPanelNotifications as fetchMessagePanelNotifications } from '@/lib/panel-notifications';
import { toPanelNotification } from '@/lib/serenata-notifications';
import { OWNER_ROLE_LABEL } from '@/lib/serenatas-terminology';

export type PanelNavItem = Omit<PanelTreeItem, 'id'> & { id: Section };

/** Cada sección de Serenatas y su lugar en el árbol común de Simple. */
const TREE: Partial<Record<Section, PanelSectionId>> = {
    home: 'inicio',
    mariachis: 'explorar',
    solicitudes: 'solicitudes',
    invitations: 'invitaciones',
    agenda: 'agenda',
    serenatas: 'serenatas',
    servicios: 'servicios',
    contactos: 'clientes',
    mensajes: 'mensajes',
    opiniones: 'opiniones',
    finanzas: 'finanzas',
    publicidad: 'promocion',
    estadisticas: 'estadisticas',
    guardados: 'guardados',
    'mi-negocio': 'mi-negocio',
    profile: 'configuracion',
};

const CLIENT_SECTIONS: Section[] = ['home', 'mariachis', 'serenatas', 'mensajes', 'guardados', 'profile'];
const OWNER_SECTIONS: Section[] = ['home', 'solicitudes', 'agenda', 'servicios', 'contactos', 'mensajes', 'opiniones', 'finanzas', 'publicidad', 'estadisticas', 'mi-negocio', 'profile'];
const MUSICIAN_SECTIONS: Section[] = ['home', 'invitations', 'agenda', 'serenatas', 'mensajes', 'profile'];

function navFor(sections: Section[]): PanelNavItem[] {
    const ids = new Map(sections.flatMap((section) => (TREE[section] ? [[TREE[section], section] as const] : [])));
    return buildPanelNav([...ids].map(([id, section]) => ({
        id,
        href: section === 'mariachis' ? CLIENT_MARKETPLACE_HREF : panelSectionHref(section),
    }))).map((item) => ({ ...item, id: ids.get(item.id)! }));
}

export type PrimaryActionConfig = {
    label: string;
    href: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    show: boolean;
};

export function getPrimaryActionConfig(
    mode: AppMode,
    profiles: Profiles,
    pathname?: string,
    activeRole?: SerenataRole,
): PrimaryActionConfig {
    if ((activeRole ?? resolveActiveSerenataRole(profiles)) === 'owner' && ownerFeaturesEnabled(profiles)) {
        return {
            label: 'Agenda',
            href: panelSectionHref('agenda'),
            icon: panelSectionIcon('agenda'),
            show: true,
        };
    }
    if (mode === 'client') {
        if (pathname && isClientMarketplaceHref(pathname)) {
            return {
                label: 'Serenatas',
                href: panelSectionHref('serenatas'),
                icon: panelSectionIcon('serenatas'),
                show: true,
            };
        }
        return { label: 'Explorar mariachis', href: CLIENT_MARKETPLACE_HREF, icon: panelSectionIcon('explorar'), show: true };
    }
    return { label: 'Ver invitaciones', href: panelSectionHref('invitations'), icon: panelSectionIcon('invitaciones'), show: true };
}

export function getPanelNavItems(
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): PanelNavItem[] {
    const role = activeRole ?? resolveActiveSerenataRole(profiles);
    if (mode === 'client' || role === 'client') return navFor(CLIENT_SECTIONS);
    if (role === 'owner' && ownerFeaturesEnabled(profiles)) return navFor(OWNER_SECTIONS);
    return navFor(profiles.musician ? MUSICIAN_SECTIONS : ['home', 'profile']);
}

/**
 * Tabs visibles en la barra inferior del celular (4 ítems + «Más», que abre el menú completo
 * con Configuración al final). Mismo esqueleto que el resto de Simple.
 */
export function getMobileBottomNavItems(
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): PanelNavItem[] {
    const role = activeRole ?? resolveActiveSerenataRole(profiles);
    if (mode === 'client' || role === 'client') {
        return getPanelNavItems(mode, profiles, role).filter((t) =>
            ['home', 'mariachis', 'serenatas', 'mensajes'].includes(t.id),
        );
    }
    if (role === 'owner' && ownerFeaturesEnabled(profiles)) {
        return getPanelNavItems(mode, profiles, role).filter((t) =>
            ['home', 'solicitudes', 'agenda', 'mensajes'].includes(t.id),
        );
    }
    return getPanelNavItems(mode, profiles, role).filter((t) =>
        ['home', 'invitations', 'agenda', 'serenatas'].includes(t.id),
    );
}

export function getMarketplaceNavItems(
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): MarketplacePanelNavItem[] {
    return getPanelNavItems(mode, profiles, activeRole).map((item) => ({
        href: item.href,
        label: item.label,
        icon: item.icon,
        badge: item.badge,
        section: item.section,
        sectionHidden: item.sectionHidden,
    }));
}

export function isPanelNavActive(pathname: string, href: string, currentSection?: string | null): boolean {
    try {
        const url = new URL(href, 'http://localhost');
        const hrefSection = sectionFromPanelPath(url.pathname) ?? url.searchParams.get('section');
        if (hrefSection && currentSection) {
            if (hrefSection === 'servicios' && currentSection === 'servicios') {
                return true;
            }
            if (hrefSection === 'mi-negocio' && currentSection === 'groups') {
                return true;
            }
            if (
                (hrefSection === 'mariachis' || hrefSection === 'grupos')
                && (currentSection === 'mariachis' || currentSection === 'grupos')
            ) {
                return true;
            }
            // El mapa es una vista de la agenda.
            if (hrefSection === 'agenda' && currentSection === 'map') return true;
            return hrefSection === currentSection;
        }
        if (pathname === url.pathname) return true;
    } catch {
        // ignore malformed href
    }
    return false;
}

async function fetchNotifications(inAppEnabled = true): Promise<PanelNotification[]> {
    if (!inAppEnabled) return [];
    try {
        const response = await serenatasApi.notifications();
        if (!response.ok) return [];
        return response.items.filter((item) => item.isRead !== true).map(toPanelNotification);
    } catch {
        return [];
    }
}

/** Avisos de la campana: mensajes y serenatas juntos, los más nuevos primero. */
export async function fetchAllPanelNotifications(): Promise<PanelNotification[]> {
    const lists = await Promise.all([fetchMessagePanelNotifications(), fetchNotifications()]);
    return lists.flat().sort((a, b) => b.createdAt - a.createdAt).slice(0, 8);
}

export function notifyPanelNotificationsChanged(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('simple:panel-notifications-changed'));
}

export async function markNotificationReadAndRefresh(notificationId: string): Promise<void> {
    try {
        await serenatasApi.markNotificationRead(notificationId);
        notifyPanelNotificationsChanged();
    } catch {
        // ignore — la navegación sigue aunque falle el marcado
    }
}

export async function markAllPanelNotificationsRead(): Promise<void> {
    try {
        await serenatasApi.markAllNotificationsRead();
        notifyPanelNotificationsChanged();
    } catch {
        // ignore
    }
}

/** Etiqueta del tipo de cuenta en sidebar y cabecera del panel. */
export function panelAccountTypeLabel(profiles: Profiles, activeRole?: SerenataRole): string {
    const role = activeRole ?? resolveActiveSerenataRole(profiles);
    if (role === 'owner' && profiles.owner) return OWNER_ROLE_LABEL;
    if (role === 'musician' && profiles.musician) return 'Músico';
    if (role === 'client' && profiles.client) return 'Cliente';
    return 'Usuario';
}

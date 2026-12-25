'use client';

import type { ComponentType } from 'react';
import {
    IconHome,
    IconUsersGroup,
    IconMusic,
    IconBell,
    IconCalendar,
    IconMap,
    IconAddressBook,
    IconChartBar,
    IconCash,
    IconSettings,
    IconBriefcase,
    IconBookmark,
    IconMessageCircle,
    IconRocket,
    IconListDetails,
} from '@tabler/icons-react';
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

export type PanelNavItem = {
    id: Section;
    href: string;
    label: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    badge?: string;
    /** Grupo del menú lateral (solo en el modo dueño, que tiene más secciones). */
    section?: string;
    sectionHidden?: boolean;
};

const BUSINESS = 'Negocio';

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
            icon: IconCalendar,
            show: true,
        };
    }
    if (mode === 'client') {
        if (pathname && isClientMarketplaceHref(pathname)) {
            return {
                label: 'Serenatas',
                href: panelSectionHref('serenatas'),
                icon: IconMusic,
                show: true,
            };
        }
        return { label: 'Explorar mariachis', href: CLIENT_MARKETPLACE_HREF, icon: IconUsersGroup, show: true };
    }
    return { label: 'Ver invitaciones', href: panelSectionHref('invitations'), icon: IconUsersGroup, show: true };
}

export function getPanelNavItems(
    mode: AppMode,
    profiles: Profiles,
    activeRole?: SerenataRole,
): PanelNavItem[] {
    const role = activeRole ?? resolveActiveSerenataRole(profiles);
    const items: PanelNavItem[] = [
        {
            id: 'home',
            href: panelSectionHref('home'),
            label: mode === 'client' ? 'Mi portal' : 'Inicio',
            icon: IconHome,
        },
    ];

    if (mode === 'client' || role === 'client') {
        items.push({ id: 'mariachis', href: CLIENT_MARKETPLACE_HREF, label: 'Explorar', icon: IconUsersGroup });
        items.push({ id: 'serenatas', href: panelSectionHref('serenatas'), label: 'Serenatas', icon: IconMusic });
        items.push({ id: 'mensajes', href: panelSectionHref('mensajes'), label: 'Mensajes', icon: IconMessageCircle });
        items.push({ id: 'guardados', href: panelSectionHref('guardados'), label: 'Guardados', icon: IconBookmark });
        items.push({ id: 'profile', href: panelSectionHref('profile'), label: 'Configuración', icon: IconSettings, section: 'settings', sectionHidden: true });
        return items;
    }

    const isOwner = role === 'owner' && ownerFeaturesEnabled(profiles);

    if (isOwner) {
        items.push({ id: 'solicitudes', href: panelSectionHref('solicitudes'), label: 'Solicitudes', icon: IconBell });
        items.push({ id: 'agenda', href: panelSectionHref('agenda'), label: 'Agenda', icon: IconCalendar });
        items.push({ id: 'map', href: panelSectionHref('map'), label: 'Mapa', icon: IconMap });
        items.push({ id: 'contactos', href: panelSectionHref('contactos'), label: 'Contactos', icon: IconAddressBook });
        items.push({ id: 'mensajes', href: panelSectionHref('mensajes'), label: 'Mensajes', icon: IconMessageCircle });
        items.push({ id: 'finanzas', href: panelSectionHref('finanzas'), label: 'Finanzas', icon: IconCash });
        items.push({ id: 'mi-negocio', href: panelSectionHref('mi-negocio'), label: 'Mi negocio', icon: IconBriefcase, section: BUSINESS });
        items.push({ id: 'servicios', href: panelSectionHref('servicios'), label: 'Mis servicios', icon: IconListDetails, section: BUSINESS });
        items.push({ id: 'publicidad', href: panelSectionHref('publicidad'), label: 'Publicidad', icon: IconRocket, section: BUSINESS });
        items.push({ id: 'estadisticas', href: panelSectionHref('estadisticas'), label: 'Estadísticas', icon: IconChartBar, section: BUSINESS });
    } else if (profiles.musician) {
        items.push({ id: 'invitations', href: panelSectionHref('invitations'), label: 'Invitaciones', icon: IconUsersGroup });
        items.push({ id: 'agenda', href: panelSectionHref('agenda'), label: 'Agenda', icon: IconCalendar });
        items.push({ id: 'serenatas', href: panelSectionHref('serenatas'), label: 'Serenatas', icon: IconMusic });
        items.push({ id: 'mensajes', href: panelSectionHref('mensajes'), label: 'Mensajes', icon: IconMessageCircle });
    }

    items.push({ id: 'profile', href: panelSectionHref('profile'), label: 'Configuración', icon: IconSettings, section: 'settings', sectionHidden: true });

    return items;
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
            if (hrefSection === 'mi-negocio' && (currentSection === 'mi-negocio' || currentSection === 'groups')) {
                return true;
            }
            if (
                (hrefSection === 'mariachis' || hrefSection === 'grupos')
                && (currentSection === 'mariachis' || currentSection === 'grupos')
            ) {
                return true;
            }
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

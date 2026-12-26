'use client';

import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { MarketplaceNotificationBell } from '@simple/marketplace-header';
import { PanelShell as SharedPanelShell } from '@simple/ui/panel';
import { useSerenata } from '@/context/serenata-context';
import { useLogoutAndGoHome } from '@/hooks/use-logout-and-go-home';
import {
    fetchAllPanelNotifications,
    getPanelNavItems,
    isPanelNavActive,
    markAllPanelNotificationsRead,
    markNotificationReadAndRefresh,
    panelAccountTypeLabel,
} from '@/components/panel/panel-nav-config';
import { CLIENT_MARKETPLACE_HREF } from '@/lib/client-marketplace';
import { panelSectionHref, sectionFromPanelPath } from '@/lib/panel-routes';
import { PanelBottomNav } from '@/components/panel/panel-bottom-nav';
import { SerenataRoleSwitcher } from '@/components/panel/serenata-role-switcher';

export function PanelShell({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? '';
    const { user, accountUser, mode, ownerFeaturesEnabled, activeRole, profiles, solicitudesPendingCount } = useSerenata();
    const logout = useLogoutAndGoHome();
    const section = sectionFromPanelPath(pathname);

    const navItems = useMemo(
        () =>
            getPanelNavItems(mode, profiles, activeRole).map(({ href, label, icon, badge, id, section: group, sectionHidden }) => ({
                href,
                label,
                icon,
                section: group,
                sectionHidden,
                badge: id === 'solicitudes' && solicitudesPendingCount > 0
                    ? String(solicitudesPendingCount)
                    : badge,
            })),
        [activeRole, mode, profiles, solicitudesPendingCount],
    );

    const activeHref = useMemo(
        () => navItems.find((item) => isPanelNavActive(pathname, item.href, section))?.href ?? null,
        [navItems, pathname, section],
    );

    const userName = accountUser?.name?.trim() || user?.name?.trim() || 'Usuario';
    const accountTypeLabel = useMemo(() => panelAccountTypeLabel(profiles, activeRole), [activeRole, profiles]);

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{ name: userName, role: accountTypeLabel, avatar: accountUser?.avatar || user?.avatar, email: user?.email }}
            roleLabel={accountTypeLabel}
            footerHref="/mariachis"
            footerLabel="Volver al sitio"
            accountHref={panelSectionHref('profile')}
            bottomNav={<PanelBottomNav />}
            frame={{
                appId: 'simpleserenatas',
                primary: mode === 'client' ? { label: 'Pedir serenata', href: CLIENT_MARKETPLACE_HREF }
                    : ownerFeaturesEnabled ? { label: 'Nueva serenata', href: `${panelSectionHref('agenda')}?action=create` } : null,
                notificationSlot: (
                    <MarketplaceNotificationBell
                        fetchPanelNotifications={fetchAllPanelNotifications}
                        panelLinkPrefetch={false}
                        onNotificationOpened={(item) => markNotificationReadAndRefresh(item.id)}
                        onMarkAllNotificationsRead={markAllPanelNotificationsRead}
                    />
                ),
                onLogout: () => void logout(),
                context: <SerenataRoleSwitcher sidebar />,
            }}
            chromeEnabled
            isVerified={user?.status === 'verified'}
            activeHref={activeHref}
        >
            <SerenataRoleSwitcher />
            {children}
        </SharedPanelShell>
    );
}

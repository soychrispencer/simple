'use client';

import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { MarketplaceNotificationBell } from '@simple/marketplace-header';
import { PanelSettingsGroups, PanelShell as SharedPanelShell, SERENATAS_BUSINESS_TABS } from '@simple/ui/panel';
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
import { panelSectionHref, sectionFromPanelPath } from '@/lib/panel-routes';
import { PanelBottomNav } from '@/components/panel/panel-bottom-nav';
import { ownerFeaturesEnabled } from '@/lib/app-mode';
import { getAccountPillItems, profileSectionHref } from '@/lib/account-tab';
import { SerenataRoleSwitcher } from '@/components/panel/serenata-role-switcher';

const STORAGE_COLLAPSED = 'simpleserenatas:panel:collapsed';

export function PanelShell({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? '';
    const { user, accountUser, mode, activeRole, profiles, solicitudesPendingCount } = useSerenata();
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

    const settingsGroups = useMemo(() => {
        const account = { label: 'Tu cuenta', items: getAccountPillItems(mode, profiles, activeRole).map(({ key, label }) => ({ key, label, href: profileSectionHref(key) })) };
        return mode === 'work' && activeRole === 'owner' && ownerFeaturesEnabled(profiles)
            ? [{ label: 'Tu negocio', items: SERENATAS_BUSINESS_TABS }, account]
            : [account];
    }, [activeRole, mode, profiles]);

    const activeHref = useMemo(
        () => navItems.find((item) => isPanelNavActive(pathname, item.href, section))?.href ?? null,
        [navItems, pathname, section],
    );

    const userName = accountUser?.name?.trim() || user?.name?.trim() || 'Usuario';
    const accountTypeLabel = useMemo(() => panelAccountTypeLabel(profiles, activeRole), [activeRole, profiles]);

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{ name: userName, role: accountTypeLabel, avatar: accountUser?.avatar || user?.avatar }}
            roleLabel={accountTypeLabel}
            collapsedStorageKey={STORAGE_COLLAPSED}
            footerHref="/mariachis"
            footerLabel="Explorar mariachis"
            accountHref={panelSectionHref('profile')}
            bottomNav={<PanelBottomNav />}
            frame={{
                appId: 'simpleserenatas',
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
            <PanelSettingsGroups.Provider value={settingsGroups}>
                <SerenataRoleSwitcher />
                {children}
            </PanelSettingsGroups.Provider>
        </SharedPanelShell>
    );
}

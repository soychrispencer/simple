'use client';

import { useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { MarketplaceNotificationBell } from '@simple/marketplace-header';
import { IconArrowLeft } from '@tabler/icons-react';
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
import { panelSectionHref, sectionFromPanelPath } from '@/lib/panel-routes';
import { PanelBottomNav } from '@/components/panel/panel-bottom-nav';
import { SerenataRoleSwitcher } from '@/components/panel/serenata-role-switcher';

const STORAGE_COLLAPSED = 'simpleserenatas:panel:collapsed';

export function PanelShell({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? '';
    const { user, accountUser, mode, activeRole, profiles, solicitudesPendingCount } = useSerenata();
    const logout = useLogoutAndGoHome();
    const section = sectionFromPanelPath(pathname);

    const navItems = useMemo(
        () =>
            // Mi cuenta se abre desde la foto, no desde la lista.
            getPanelNavItems(mode, profiles, activeRole).filter((item) => item.id !== 'profile').map(({ href, label, icon, badge, id, section: group }) => ({
                href,
                label,
                icon,
                section: group,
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
            user={{ name: userName, role: accountTypeLabel, avatar: accountUser?.avatar || user?.avatar }}
            roleLabel={accountTypeLabel}
            collapsedStorageKey={STORAGE_COLLAPSED}
            footerHref="/mariachis"
            footerLabel="Explorar mariachis"
            footerIcon={IconArrowLeft}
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
            <>
                <SerenataRoleSwitcher />
                {children}
            </>
        </SharedPanelShell>
    );
}

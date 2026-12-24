'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { IconArrowLeft } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { MarketplaceNotificationBell } from '@simple/marketplace-header';
import {
    PanelAccountSwitcher,
    PanelPageFrame,
    PanelShell as SharedPanelShell,
} from '@simple/ui/panel';
import {
    getTiendasPanelNavItems,
    isTiendasPanelNavActive,
} from '@/components/panel/panel-nav-config';
import { fetchTiendasNotifications } from '@/components/layout/header';
import { TiendasPanelBottomNav } from '@/components/panel/panel-bottom-nav';
import {
    buildTiendasCommandItems,
    createTiendasProductSearch,
} from '@/components/panel/tiendas-command-palette';
import { tiendasFetch, type SellerOverviewResponse } from '@/lib/tiendas-api';

const STORAGE_COLLAPSED = 'simpletiendas:panel:collapsed';

export function TiendasPanelShell({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const pathname = usePathname() ?? '';
    const [accountContext, setAccountContext] = useState<{
        userId: string;
        role: string | null;
        accountName: string | null;
        isPersonal: boolean;
    } | null>(null);
    const [storeMeta, setStoreMeta] = useState<{
        displayName: string;
        logoUrl: string | null;
        isVerified: boolean;
        pendingActionCount: number;
    } | null>(null);

    const handleAccountContext = useCallback((ctx: {
        account: { isPersonal: boolean; name?: string | null } | null;
        memberships: Array<{ role: string; isDefault: boolean }>;
    }) => {
        if (!user?.id) return;
        const activeMembership = ctx.memberships.find((m) => m.isDefault);
        setAccountContext({
            userId: user.id,
            role: activeMembership?.role ?? null,
            accountName: ctx.account?.name ?? null,
            isPersonal: ctx.account?.isPersonal ?? true,
        });
    }, [user?.id]);

    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        void tiendasFetch<SellerOverviewResponse>('/api/tiendas/panel/overview').then((res) => {
            if (cancelled || !res.ok || !res.data) return;
            setStoreMeta({
                displayName: res.data.store.displayName,
                logoUrl: res.data.store.logoUrl ?? null,
                isVerified: res.data.store.isVerified,
                pendingActionCount: res.data.metrics.pendingActionCount,
            });
        }).catch(() => undefined);
        return () => { cancelled = true; };
    }, [user?.id, pathname]);

    const navItems = useMemo(() => {
        const base = getTiendasPanelNavItems();
        if (!storeMeta || storeMeta.pendingActionCount <= 0) return base;
        return base.map((item) =>
            item.href === '/panel/pedidos'
                ? { ...item, badge: String(storeMeta.pendingActionCount), attention: true }
                : item,
        );
    }, [storeMeta]);

    const commandPalette = useMemo(
        () => ({
            items: buildTiendasCommandItems(navItems),
            search: createTiendasProductSearch(),
        }),
        [navItems],
    );

    const activeHref = useMemo(
        () => navItems.find((item) => isTiendasPanelNavActive(pathname, item.href))?.href ?? null,
        [navItems, pathname],
    );

    const isPersonal = accountContext?.userId === user?.id ? accountContext?.isPersonal ?? true : true;
    const role = accountContext?.userId === user?.id ? accountContext?.role ?? null : null;
    const accountName = accountContext?.userId === user?.id ? accountContext?.accountName ?? null : null;
    const roleLabel = isPersonal
        ? 'Tu tienda'
        : role === 'owner'
            ? accountName || 'Equipo'
            : role === 'admin'
                ? `${accountName || 'Equipo'}, administra`
                : `${accountName || 'Equipo'}, integrante`;

    const displayName = storeMeta?.displayName || user?.name?.trim() || 'Mi tienda';

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{
                name: displayName,
                role: roleLabel,
                avatar: storeMeta?.logoUrl ?? user?.avatar ?? undefined,
            }}
            roleLabel={roleLabel}
            collapsedStorageKey={STORAGE_COLLAPSED}
            activeHref={activeHref}
            accountHref="/panel/mi-cuenta"
            accountLabel="Tu cuenta"
            footerHref="/explorar"
            footerLabel="Ver productos"
            footerIcon={IconArrowLeft}
            bottomNav={<TiendasPanelBottomNav pendingOrders={storeMeta?.pendingActionCount} />}
            frame={{
                appId: 'simpletiendas',
                notificationSlot: <MarketplaceNotificationBell fetchPanelNotifications={fetchTiendasNotifications} />,
                onLogout: () => void logout(),
            }}
            commandPalette={commandPalette}
            isVerified={!user || user.status === 'verified'}
        >
            <>
                <PanelAccountSwitcher userId={user?.id} onContextLoaded={handleAccountContext} />
                <PanelPageFrame>{children}</PanelPageFrame>
            </>
        </SharedPanelShell>
    );
}

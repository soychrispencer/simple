'use client';

import { MarketplaceNotificationBell } from '@simple/marketplace-header';
import { fetchTicketsNotifications } from '@/lib/notifications';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { PanelPageFrame, PanelShell as SharedPanelShell, useAccountSpaces, withPanelAttention } from '@simple/ui/panel';
import type { AccountMembership, SimpleAccount } from '@simple/utils';
import {
    getTicketsPanelNavItems,
    isTicketsPanelNavActive,
} from '@/components/panel/panel-nav-config';
import { TicketsPanelBottomNav } from '@/components/panel/panel-bottom-nav';
import {
    buildTicketsCommandItems,
    createTicketsEventSearch,
} from '@/components/panel/tickets-command-palette';
import { useTicketsSetup } from '@/hooks/use-tickets-setup';

export function TicketsPanelShell({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const pathname = usePathname() ?? '';
    const [accountRole, setAccountRole] = useState<string | null>(null);
    const [accountName, setAccountName] = useState<string | null>(null);
    const [isPersonal, setIsPersonal] = useState(true);

    const handleAccountContext = useCallback((ctx: { account: SimpleAccount | null; memberships: AccountMembership[] }) => {
        setAccountRole(ctx.memberships.find((m) => m.isDefault)?.role ?? null);
        setAccountName(ctx.account?.name ?? null);
        setIsPersonal(ctx.account?.isPersonal ?? true);
    }, []);
    const spaces = useAccountSpaces(user?.id, handleAccountContext);

    const setup = useTicketsSetup(Boolean(user?.id));
    const navItems = useMemo(() => {
        const base = getTicketsPanelNavItems();
        if (setup.loading) return base;
        return withPanelAttention(
            base,
            setup.steps.filter((step) => !step.complete).map((step) => step.href),
            isTicketsPanelNavActive,
        );
    }, [setup.loading, setup.steps]);

    const commandPalette = useMemo(
        () => ({
            items: buildTicketsCommandItems(navItems),
            search: createTicketsEventSearch(),
        }),
        [navItems],
    );

    const activeHref = useMemo(
        () => navItems.find((item) => isTicketsPanelNavActive(pathname, item.href))?.href ?? null,
        [navItems, pathname],
    );

    const roleLabel = isPersonal
        ? 'Organizador'
        : accountRole === 'owner'
            ? accountName || 'Productora'
            : accountRole === 'admin'
                ? `${accountName || 'Productora'}, administra`
                : `${accountName || 'Productora'}, integrante`;

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{
                name: user?.name?.trim() || 'Organizador',
                role: accountRole ?? 'owner',
                avatar: user?.avatar ?? undefined,
                email: user?.email,
            }}
            roleLabel={roleLabel}
            activeHref={activeHref}
            accountHref="/panel/mi-cuenta"
            footerHref="/"
            footerLabel="Volver al sitio"
            bottomNav={<TicketsPanelBottomNav />}
            frame={{ appId: 'simpletickets', primary: { label: 'Crear evento', href: '/panel/eventos/nuevo' }, notificationSlot: <MarketplaceNotificationBell fetchPanelNotifications={fetchTicketsNotifications} />, onLogout: () => void logout(), context: spaces }}
            commandPalette={commandPalette}
            isVerified={!user || user.status === 'verified'}
        >
            <PanelPageFrame>{children}</PanelPageFrame>
        </SharedPanelShell>
    );
}

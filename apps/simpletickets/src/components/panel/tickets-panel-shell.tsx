'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { IconArrowLeft } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { PanelPageFrame, PanelShell as SharedPanelShell } from '@simple/ui/panel';
import { fetchCurrentAccountContext } from '@simple/utils';
import {
    getTicketsPanelNavItems,
    isTicketsPanelNavActive,
    withTicketsSetupAttention,
} from '@/components/panel/panel-nav-config';
import { TicketsPanelBottomNav } from '@/components/panel/panel-bottom-nav';
import {
    buildTicketsCommandItems,
    createTicketsEventSearch,
} from '@/components/panel/tickets-command-palette';
import { useTicketsSetup } from '@/hooks/use-tickets-setup';

const STORAGE_COLLAPSED = 'simpletickets:panel:collapsed';

export function TicketsPanelShell({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const pathname = usePathname() ?? '';
    const [accountRole, setAccountRole] = useState<string | null>(null);
    const [accountName, setAccountName] = useState<string | null>(null);
    const [isPersonal, setIsPersonal] = useState(true);

    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        void fetchCurrentAccountContext().then((ctx) => {
            if (cancelled || !ctx) return;
            const activeMembership = ctx.memberships.find((m) => m.isDefault);
            setAccountRole(activeMembership?.role ?? null);
            setAccountName(ctx.account?.name ?? null);
            setIsPersonal(ctx.account?.isPersonal ?? true);
        }).catch(() => {});
        return () => { cancelled = true; };
    }, [user?.id]);

    const setup = useTicketsSetup(Boolean(user?.id));
    const navItems = useMemo(() => {
        const base = getTicketsPanelNavItems();
        if (setup.loading) return base;
        return withTicketsSetupAttention(
            base,
            setup.steps.filter((step) => !step.complete).map((step) => step.href),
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
            }}
            roleLabel={roleLabel}
            collapsedStorageKey={STORAGE_COLLAPSED}
            activeHref={activeHref}
            accountHref="/panel/mi-cuenta"
            accountLabel="Tu cuenta"
            footerHref="/"
            footerLabel="Ver eventos"
            footerIcon={IconArrowLeft}
            bottomNav={<TicketsPanelBottomNav />}
            frame={{ appId: 'simpletickets', onLogout: () => void logout() }}
            commandPalette={commandPalette}
            isVerified={!user || user.status === 'verified'}
        >
            <PanelPageFrame>{children}</PanelPageFrame>
        </SharedPanelShell>
    );
}

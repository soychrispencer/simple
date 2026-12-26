'use client';

import { useCallback, useMemo, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { PanelShell as SharedPanelShell, useAccountSpaces, useTabMemory, withPanelAttention } from '@simple/ui/panel';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { NotificationBell } from '@/components/panel/notification-bell';
import { PanelBottomNav } from '@/components/panel/panel-bottom-nav';
import { getPanelNavItems, isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useAgendaBusinessSetup } from '@/hooks/use-agenda-business-setup';
import { buildAgendaCommandItems, createAgendaClientSearch } from '@/components/panel/agenda-command-palette';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

export function PanelShell({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const vocab = useAgendaVocab();
    const [accountContext, setAccountContext] = useTabMemory<{
        userId: string;
        role: string | null;
        isPersonal: boolean;
    } | null>('account', null);
    const accountContextIsCurrent = Boolean(user?.id && accountContext?.userId === user.id);
    const accountRole = accountContextIsCurrent ? accountContext?.role ?? null : null;
    const isPersonalAccount = accountContextIsCurrent ? accountContext?.isPersonal ?? true : true;

    usePushNotifications(!!user);

    const pathname = usePathname() ?? '';

    const handleAccountContext = useCallback((context: {
        account: { isPersonal: boolean } | null;
        memberships: Array<{ role: string; isDefault: boolean }>;
    }) => {
        if (!user?.id) return;
        const activeMembership = context.memberships.find((membership) => membership.isDefault);
        setAccountContext({
            userId: user.id,
            role: activeMembership?.role ?? null,
            isPersonal: context.account?.isPersonal ?? true,
        });
    }, [setAccountContext, user?.id]);

    const spaces = useAccountSpaces(user?.id, handleAccountContext);

    const setup = useAgendaBusinessSetup(Boolean(user?.id));
    const navItems = useMemo(() => {
        const items = getPanelNavItems(vocab.Clients, accountRole, isPersonalAccount);
        if (setup.loading) return items;
        return withPanelAttention(items, setup.steps.filter((step) => !step.complete).map((step) => step.href), isPanelNavActive);
    }, [accountRole, isPersonalAccount, vocab.Clients, setup.loading, setup.steps]);
    const commandPalette = useMemo(() => ({
        items: buildAgendaCommandItems(navItems, vocab.Clients),
        search: createAgendaClientSearch(vocab.Clients),
    }), [navItems, vocab.Clients]);
    const activeHref = useMemo(
        () => navItems.find((item) => isPanelNavActive(pathname, item.href))?.href ?? null,
        [navItems, pathname],
    );

    const userName = user?.name?.trim() || 'Usuario';
    const roleLabel = isPersonalAccount
        ? 'Personal'
        : accountRole === 'owner'
            ? 'Dueño del negocio'
            : accountRole === 'admin'
                ? 'Administrador'
                : accountRole === 'agent'
                    ? 'Agente'
                    : 'Integrante';

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{ name: userName, role: roleLabel, avatar: user?.avatar, email: user?.email }}
            roleLabel={roleLabel}
            footerHref="/"
            footerLabel="Volver al sitio"
            mobileDrawerTitle="Menú"
            accountHref="/panel/mi-cuenta"
            commandPalette={commandPalette}
            bottomNav={<PanelBottomNav />}
            chromeEnabled
            frame={{ appId: 'simpleagenda', primary: { label: 'Nueva cita', href: '/panel/agenda?nueva=1' }, notificationSlot: <NotificationBell />, onLogout: () => void logout(), context: spaces }}
            isVerified={user?.status === 'verified'}
            activeHref={activeHref}
        >
            {children}
        </SharedPanelShell>
    );
}

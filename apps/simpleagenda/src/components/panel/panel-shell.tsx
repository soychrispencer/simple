'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { IconHome } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { PanelShell as SharedPanelShell } from '@simple/ui/panel';
import { fetchCurrentAccountContext, switchCurrentAccount } from '@simple/utils';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { NotificationBell } from '@/components/panel/notification-bell';
import { PanelBottomNav } from '@/components/panel/panel-bottom-nav';
import { getPanelNavItems, isPanelNavActive, withSetupAttention } from '@/components/panel/panel-nav-config';
import { useAgendaBusinessSetup } from '@/hooks/use-agenda-business-setup';
import { buildAgendaCommandItems, createAgendaClientSearch } from '@/components/panel/agenda-command-palette';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';

const STORAGE_COLLAPSED = 'simpleagenda:panel:collapsed';

export function PanelShell({ children }: { children: ReactNode }) {
    const { user, logout } = useAuth();
    const vocab = useAgendaVocab();
    const [accountContext, setAccountContext] = useState<{
        userId: string;
        role: string | null;
        isPersonal: boolean;
    } | null>(null);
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
    }, [user?.id]);

    useEffect(() => {
        if (!user?.id) return;
        let active = true;
        void fetchCurrentAccountContext().then(async (context) => {
            if (!active || !context) return;
            if (context.account?.isPersonal === false) {
                const personal = context.memberships.find((m) => m.account?.isPersonal && m.accountId !== context.account?.id);
                if (personal) {
                    const guardKey = `simpleagenda:personal-switch:${user.id}`;
                    const alreadyTried = typeof window !== 'undefined' && window.sessionStorage.getItem(guardKey) === '1';
                    if (!alreadyTried) {
                        if (typeof window !== 'undefined') window.sessionStorage.setItem(guardKey, '1');
                        const switched = await switchCurrentAccount(personal.accountId).catch(() => ({ ok: false }));
                        if (switched.ok && typeof window !== 'undefined') {
                            window.location.reload();
                            return;
                        }
                    }
                }
            }
            handleAccountContext(context);
        }).catch(() => {});
        return () => { active = false; };
    }, [handleAccountContext, user?.id]);

    const setup = useAgendaBusinessSetup(Boolean(user?.id));
    const navItems = useMemo(() => {
        const items = getPanelNavItems(vocab.Clients, accountRole, isPersonalAccount);
        if (setup.loading) return items;
        return withSetupAttention(items, setup.steps.filter((step) => !step.complete).map((step) => step.href));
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
            ? 'Dueño del espacio'
            : accountRole === 'admin'
                ? 'Administrador'
                : accountRole === 'agent'
                    ? 'Agente'
                    : 'Integrante';

    return (
        <SharedPanelShell
            navItems={navItems}
            user={{ name: userName, role: roleLabel, avatar: user?.avatar }}
            roleLabel={roleLabel}
            collapsedStorageKey={STORAGE_COLLAPSED}
            footerHref="/"
            footerLabel="Volver al sitio"
            mobileDrawerTitle="Menú"
            footerIcon={IconHome}
            accountHref="/panel/mi-cuenta"
            accountLabel="Tu cuenta"
            commandPalette={commandPalette}
            bottomNav={<PanelBottomNav />}
            chromeEnabled
            frame={{ appId: 'simpleagenda', notificationSlot: <NotificationBell />, onLogout: () => void logout() }}
            isVerified={user?.status === 'verified'}
            activeHref={activeHref}
        >
            {children}
        </SharedPanelShell>
    );
}

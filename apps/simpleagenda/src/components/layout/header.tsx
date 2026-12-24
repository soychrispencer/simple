'use client';

import { useCallback, useEffect, useState } from 'react';
import { IconLayoutDashboard, IconPlus } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { fetchCurrentAccountContext, resolveOperatorLandingCopy } from '@simple/utils';
import { getPanelNavItems, isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useAgendaVocab } from '@/components/panel/agenda-vocab-context';
import { NotificationBell } from '@/components/panel/notification-bell';
import { fetchPanelNotifications } from '@/lib/panel-notifications';
import { useAgendaLaunchMode } from '@/components/layout/agenda-launch-mode-context';

/**
 * `panel`: dentro del panel no se muestran los enlaces de la landing
 * (Cómo funciona, Planes…), que no le sirven a quien ya tiene cuenta.
 */
export function Header({ variant = 'site' }: { variant?: 'site' | 'panel' } = {}) {
    const agendaLaunchMode = useAgendaLaunchMode();
    const copy = resolveOperatorLandingCopy('agenda');
    const vocab = useAgendaVocab();
    const [accountRole, setAccountRole] = useState<string | null>(null);
    const [isPersonalAccount, setIsPersonalAccount] = useState(true);
    useEffect(() => {
        let cancelled = false;
        void fetchCurrentAccountContext().then((context) => {
            if (cancelled || !context) return;
            const activeMembership = context.memberships.find((membership) => membership.isDefault);
            setAccountRole(activeMembership?.role ?? null);
            setIsPersonalAccount(context.account?.isPersonal ?? true);
        });
        return () => { cancelled = true; };
    }, []);
    const getItems = useCallback(
        () => getPanelNavItems(vocab.Clients, accountRole, isPersonalAccount),
        [accountRole, isPersonalAccount, vocab.Clients],
    );
    const publicLinks = variant === 'panel' ? [] : [
        { href: '/#como-funciona', label: 'Cómo funciona' },
        ...(!agendaLaunchMode ? [{ href: '/#planes', label: 'Planes' }] : []),
        { href: '/profesionales', label: 'Profesionales' },
    ];

    return (
        <MarketplaceHeader
            brandAppId="simpleagenda"
            appSwitcher={variant === 'panel'}
            publicLinks={publicLinks}
            getPanelNavItems={getItems}
            isPanelNavActive={isPanelNavActive}
            fetchPanelNotifications={fetchPanelNotifications}
            notificationSlot={<NotificationBell />}
            /* En la portada, quien ya inició sesión ve cómo volver a lo suyo. */
            primaryActionLabel={variant === 'panel' ? 'Nueva cita' : 'Ir a mi panel'}
            primaryActionHref={variant === 'panel' ? '/panel/agenda?nueva=1' : '/panel'}
            primaryActionIcon={variant === 'panel' ? IconPlus : IconLayoutDashboard}
            guestRegisterLabel={copy.headerCta}
            /* La barra completa no cabe hasta 1024px: el menú aparece en lg. */
            desktopNavigationAt="lg"
        />
    );
}

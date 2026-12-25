'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@simple/auth';
import { getMarketplacePanelNavItems, isMarketplacePanelNavActive, useMarketplacePanelBilling } from '@simple/ui/panel';
import { clearSavedListingsCache, fetchCurrentAccountContext, fetchPanelNotifications, syncSavedListingsFromApi } from '@simple/utils';
import { MarketplaceHeader, type MarketplaceHeaderProps } from './marketplace-header';

const SAVED_LISTINGS = { clearCache: clearSavedListingsCache, syncFromApi: syncSavedListingsFromApi };

/** Encabezado de Autos y Propiedades: el menú de la cuenta depende del rol y del plan. */
export function MarketplaceSiteHeader({ vertical, ...props }: { vertical: 'autos' | 'propiedades' } & Pick<MarketplaceHeaderProps, 'publicLinks' | 'desktopNavigationAt'>) {
    const { user } = useAuth();
    const [accountContext, setAccountContext] = useState<{ userId: string; role: string | null; isPersonal: boolean } | null>(null);
    const { billing } = useMarketplacePanelBilling(vertical, user?.id);
    const fetchNotifications = useMemo(() => () => fetchPanelNotifications(vertical), [vertical]);

    useEffect(() => {
        if (!user?.id) {
            setAccountContext(null);
            return;
        }
        const requestedUserId = user.id;
        let cancelled = false;
        setAccountContext(null);
        void fetchCurrentAccountContext().then((context) => {
            if (cancelled || !context) return;
            const activeMembership = context.memberships.find((membership) => membership.isDefault);
            if (!activeMembership) return;
            setAccountContext({
                userId: requestedUserId,
                role: activeMembership.role,
                isPersonal: context.account?.isPersonal ?? true,
            });
        }).catch(() => undefined);
        return () => { cancelled = true; };
    }, [user?.id]);

    const getPanelNavItems = useCallback(() => {
        if (!user?.id || accountContext?.userId !== user.id) return getMarketplacePanelNavItems('agent', false, null);
        return getMarketplacePanelNavItems(accountContext.role, accountContext.isPersonal, billing?.accountKind ?? null);
    }, [accountContext, billing?.accountKind, user?.id]);

    return (
        <MarketplaceHeader
            brandAppId={vertical === 'autos' ? 'simpleautos' : 'simplepropiedades'}
            appSwitcher
            getPanelNavItems={getPanelNavItems}
            isPanelNavActive={isMarketplacePanelNavActive}
            fetchPanelNotifications={fetchNotifications}
            savedListings={SAVED_LISTINGS}
            {...props}
        />
    );
}

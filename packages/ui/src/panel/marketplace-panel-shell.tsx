'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconAddressBook, IconFileText, IconHome, IconPlus } from '@tabler/icons-react';
import { fetchSubscriptionCatalog } from '@simple/utils';
import type { SimpleAppId } from '@simple/config';
import { SimpleBar } from '../layout/simple-bar';
import { PanelAccountSwitcher } from './account-switcher';
import { MARKETPLACE_ACCOUNT_SECTION_TABS } from './account-shell';
import { MARKETPLACE_BUSINESS_TABS } from './business-tabs';
import { getMarketplacePanelNavItems, isMarketplacePanelNavActive } from './marketplace-panel-nav';
import { openPanelMobileMenu, PanelShell } from './panel-shell';
import { PanelSettingsGroups } from './panel-settings-shell';
import { useMarketplaceBusinessBrand } from './use-marketplace-business-brand';
import { useMarketplacePanelBilling } from './use-marketplace-panel-billing';
import { useMarketplaceWorkspaceNavigation } from './use-marketplace-workspace-navigation';

const PRIMARY_HREF = '/panel/publicar';

const BOTTOM_NAV_ITEMS = [
    { href: '/panel', label: 'Inicio', icon: IconHome },
    { href: '/panel/publicaciones', label: 'Avisos', icon: IconFileText },
    { href: PRIMARY_HREF, label: 'Publicar', icon: IconPlus },
    { href: '/panel/contactos', label: 'Contactos', icon: IconAddressBook },
];

function MarketplacePanelBottomNav({ workspaceReady }: { workspaceReady: boolean }) {
    const pathname = usePathname() ?? '';
    const visibleItems = workspaceReady
        ? BOTTOM_NAV_ITEMS
        : BOTTOM_NAV_ITEMS.filter((item) => ['/panel', PRIMARY_HREF].includes(item.href));

    const navItems = visibleItems.map((item) => ({ ...item, active: isMarketplacePanelNavActive(pathname, item.href) }));

    const moreActive = !BOTTOM_NAV_ITEMS.some((item) => isMarketplacePanelNavActive(pathname, item.href));

    return (
        <SimpleBar
            items={navItems}
            LinkComponent={Link}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={moreActive}
        />
    );
}

const ACCOUNT_GROUP = { label: 'Tu cuenta', items: MARKETPLACE_ACCOUNT_SECTION_TABS };
const AGENT_SETTINGS = [ACCOUNT_GROUP];
const SETTINGS = [{ label: 'Tu negocio', items: MARKETPLACE_BUSINESS_TABS }, ACCOUNT_GROUP];

const SUBSCRIPTION_HREF = '/panel/mi-cuenta/suscripcion';
const SETUP_NAV_HREFS = new Set(['/panel', '/panel/mi-negocio', '/panel/mi-cuenta']);

/** Estructura del panel de Autos y Propiedades: menú según tu rol, barra inferior y selector de cuenta. */
export function MarketplacePanelShell({ vertical, user, notificationSlot, onLogout, children }: {
    vertical: 'autos' | 'propiedades';
    /** Campana de avisos, arriba a la derecha. */
    notificationSlot?: ReactNode;
    onLogout: () => void;
    user: { id: string; name?: string | null; avatar?: string | null; status?: string } | null | undefined;
    children: ReactNode;
}) {
    const appId: SimpleAppId = vertical === 'autos' ? 'simpleautos' : 'simplepropiedades';
    const fetchCatalog = useCallback(() => fetchSubscriptionCatalog(vertical), [vertical]);
    const [accountContext, setAccountContext] = useState<{
        userId: string;
        role: string | null;
        isPersonal: boolean;
    } | null>(null);
    const accountContextIsCurrent = Boolean(user?.id && accountContext?.userId === user.id);
    const accountRole = accountContextIsCurrent ? accountContext?.role ?? null : null;
    const isPersonalAccount = accountContextIsCurrent ? accountContext?.isPersonal ?? true : true;
    const pathname = usePathname() ?? '';
    const anonymousTeamRoute = pathname === '/panel/equipo' && !user;
    const hidePanelBottomNav = pathname.startsWith('/panel/publicar');
    const workspaceSetupReady = useMarketplaceWorkspaceNavigation(vertical, `${appId}:workspace-setup-dismissed-session`, user?.id);
    const { billing } = useMarketplacePanelBilling(SUBSCRIPTION_HREF, fetchCatalog, user?.id);
    const { logoUrl, displayName } = useMarketplaceBusinessBrand(vertical, user?.id);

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

    const navItems = useMemo(() => {
        const items = getMarketplacePanelNavItems(accountRole, isPersonalAccount, billing?.accountKind ?? null).map(({ href, label, icon, badge, section, sectionHidden }) => ({ href, label, icon, badge, section, sectionHidden }));
        return workspaceSetupReady ? items : items.filter((item) => SETUP_NAV_HREFS.has(item.href));
    }, [accountRole, billing, isPersonalAccount, workspaceSetupReady]);
    const activeHref = useMemo(
        () => navItems.find((item) => isMarketplacePanelNavActive(pathname, item.href))?.href ?? null,
        [navItems, pathname],
    );

    const userName = displayName || user?.name?.trim() || 'Usuario';
    const roleLabel = isPersonalAccount
        ? 'Cuenta personal'
        : accountRole === 'owner'
            ? 'Dueño del espacio'
            : accountRole === 'admin'
                ? 'Administrador'
                : accountRole === 'agent'
                    ? 'Agente'
                    : 'Integrante';

    return (
        <PanelShell
            navItems={anonymousTeamRoute ? [] : navItems}
            user={{ name: userName, role: roleLabel, avatar: logoUrl ?? user?.avatar ?? undefined }}
            roleLabel={roleLabel}
            collapsedStorageKey={`${appId}:panel:collapsed`}
            footerHref="/"
            footerLabel="Volver al sitio"
            accountHref="/panel/mi-cuenta"
            mobileDrawerTitle="Menú"
            frame={{ appId, notificationSlot, onLogout }}
            bottomNav={hidePanelBottomNav || anonymousTeamRoute ? undefined : <MarketplacePanelBottomNav workspaceReady={workspaceSetupReady} />}
            isVerified={!user || user.status === 'verified'}
            activeHref={activeHref}
        >
            <PanelSettingsGroups.Provider value={!isPersonalAccount && accountRole === 'agent' ? AGENT_SETTINGS : SETTINGS}>
                <PanelAccountSwitcher userId={user?.id} onContextLoaded={handleAccountContext} />
                {children}
            </PanelSettingsGroups.Provider>
        </PanelShell>
    );
}

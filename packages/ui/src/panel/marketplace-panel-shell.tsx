'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { IconPlus } from '@tabler/icons-react';
import { fetchSubscriptionCatalog } from '@simple/utils';
import type { SimpleAppId } from '@simple/config';
import { PanelAccountSwitcher } from './account-switcher';
import { getMarketplacePanelNavItems, isMarketplacePanelNavActive } from './marketplace-panel-nav';
import { PanelBottomNav } from './panel-bottom-nav';
import { PanelShell } from './panel-shell';
import { panelSectionIcon } from './panel-tree';
import { useMarketplaceBusinessBrand } from './use-marketplace-business-brand';
import { useMarketplacePanelBilling } from './use-marketplace-panel-billing';
import { useMarketplaceWorkspaceNavigation } from './use-marketplace-workspace-navigation';

const PRIMARY_HREF = '/panel/publicar';

const BOTTOM_NAV_ITEMS = [
    { href: '/panel', label: 'Inicio', icon: panelSectionIcon('inicio') },
    { href: '/panel/publicaciones', label: 'Avisos', icon: panelSectionIcon('publicaciones') },
    { href: PRIMARY_HREF, label: 'Publicar', icon: IconPlus },
    { href: '/panel/contactos', label: 'Clientes', icon: panelSectionIcon('clientes') },
];

function MarketplacePanelBottomNav({ workspaceReady }: { workspaceReady: boolean }) {
    const pathname = usePathname() ?? '';
    const visibleItems = workspaceReady
        ? BOTTOM_NAV_ITEMS
        : BOTTOM_NAV_ITEMS.filter((item) => ['/panel', PRIMARY_HREF].includes(item.href));

    const navItems = visibleItems.map((item) => ({ ...item, active: isMarketplacePanelNavActive(pathname, item.href) }));

    return <PanelBottomNav items={navItems} />;
}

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
            <PanelAccountSwitcher userId={user?.id} onContextLoaded={handleAccountContext} />
            {children}
        </PanelShell>
    );
}

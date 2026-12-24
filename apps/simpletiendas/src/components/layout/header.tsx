'use client';

import { useCallback } from 'react';
import { IconPlus, IconShoppingBag } from '@tabler/icons-react';
import { MarketplaceHeader, MarketplaceNotificationBell, type PanelNotification } from '@simple/marketplace-header';
import { CartDrawer } from '@/components/cart/cart-drawer';
import { getTiendasPanelNavItems, isTiendasPanelNavActive } from '@/components/panel/panel-nav-config';
import { useCart } from '@/context/cart-context';
import { tiendasFetch, type TiendasNotificationsResponse } from '@/lib/tiendas-api';

const PUBLIC_LINKS = [
    { href: '/explorar', label: 'Productos' },
    { href: '/tiendas', label: 'Tiendas' },
    { href: '/vender', label: 'Vende con nosotros' },
];

export async function fetchTiendasNotifications(): Promise<PanelNotification[]> {
    const res = await tiendasFetch<TiendasNotificationsResponse>('/api/tiendas/notifications');
    return res.data?.notifications ?? [];
}

/** El carro va arriba en computador; en el celular está en la barra de abajo, salvo en la ficha, que usa ese lugar para comprar. */
export function Header({ variant = 'site' }: { variant?: 'site' | 'product' | 'panel' }) {
    const { totalCount, openDrawer } = useCart();
    const getItems = useCallback(() => getTiendasPanelNavItems(), []);
    const isProduct = variant === 'product';

    return (
        <>
            <MarketplaceHeader
                brandAppId="simpletiendas"
                appSwitcher
                desktopNavigationAt="lg"
                publicLinks={PUBLIC_LINKS}
                getPanelNavItems={getItems}
                isPanelNavActive={isTiendasPanelNavActive}
                fetchPanelNotifications={fetchTiendasNotifications}
                notificationSlot={isProduct ? (
                    <div className="hidden lg:block"><MarketplaceNotificationBell fetchPanelNotifications={fetchTiendasNotifications} /></div>
                ) : undefined}
                extraAction={(
                    <button
                        type="button"
                        onClick={openDrawer}
                        className={`header-icon-chip relative ${isProduct ? '' : 'hidden! lg:inline-flex!'}`}
                        aria-label={totalCount > 0 ? `Carro, ${totalCount} ${totalCount === 1 ? 'producto' : 'productos'}` : 'Carro'}
                    >
                        <IconShoppingBag size={20} aria-hidden />
                        {totalCount > 0 ? <i className="simple-count not-italic" aria-hidden>{totalCount}</i> : null}
                    </button>
                )}
                primaryActionLabel="Publicar"
                primaryActionHref="/panel/publicar"
                primaryActionIcon={IconPlus}
            />
            <CartDrawer />
        </>
    );
}

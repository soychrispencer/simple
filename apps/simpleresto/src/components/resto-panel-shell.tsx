'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { IconArmchair, IconBuildingStore, IconCalendarEvent, IconClockHour4, IconCashRegister, IconChartBar, IconChefHat, IconHome, IconListDetails, IconMessageCircle, IconMoped, IconPackage, IconReceipt, IconSettings, IconShoppingBagPlus, IconUsers } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { PanelButton, PanelNotice, PanelShell, SkeletonCard } from '@simple/ui/panel';
import { OfflineBar } from '@/components/offline/offline-bar';
import { LocationSwitcher } from '@/components/locations/location-switcher';
import { LiveOrdersProvider, useOptionalLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';

const ROLE_LABEL = { owner: 'Dueño', staff: 'Equipo' } as const;
const ONBOARDING_PATH = '/panel/empezar';

/**
 * Navegación por flags (ADR-021): cada módulo aparece solo si su flag está
 * activo en el local; Cocina, además, si el dueño la encendió en Ajustes.
 */
function buildNavItems(flags: Record<string, boolean>, hasKitchen: boolean, hasInventory: boolean, seesSales: boolean, seesCustomers: boolean, newOrders: number, manyLocations: boolean) {
    return [
        { href: '/panel', label: 'Inicio', icon: IconHome },
        ...(flags.ordering ? [
            ...(flags.pos && flags.catalog ? [{ href: '/panel/vender', label: 'Vender', icon: IconShoppingBagPlus }] : []),
            { href: '/panel/pedidos', label: 'Pedidos', icon: IconListDetails, badge: newOrders > 0 ? String(newOrders) : undefined },
            ...(flags.kitchen && hasKitchen ? [{ href: '/panel/cocina', label: 'Cocina', icon: IconChefHat }] : []),
            { href: '/panel/mesas', label: 'Mesas', icon: IconArmchair },
            ...(flags.customers ? [{ href: '/panel/reservas', label: 'Reservas', icon: IconCalendarEvent }] : []),
            ...(flags.messaging ? [{ href: '/panel/mensajes', label: 'Mensajes', icon: IconMessageCircle }] : []),
            ...(flags.delivery ? [{ href: '/panel/delivery', label: 'Delivery', icon: IconMoped }] : []),
            ...(flags.settlement ? [{ href: '/panel/caja', label: 'Caja', icon: IconCashRegister }] : []),
            ...(flags.customers && seesCustomers ? [{ href: '/panel/clientes', label: 'Clientes', icon: IconUsers }] : []),
            ...(flags.settlement && seesSales ? [{ href: '/panel/reportes', label: 'Reportes', icon: IconChartBar }] : []),
        ] : []),
        ...(flags.catalog ? [{ href: '/panel/menu', label: 'Menú', icon: IconReceipt }] : []),
        ...(flags.catalog && flags.inventory && hasInventory ? [{ href: '/panel/inventario', label: 'Inventario', icon: IconPackage }] : []),
        ...(flags.team ? [{ href: '/panel/equipo', label: 'Equipo', icon: IconClockHour4 }] : []),
        ...(manyLocations && seesSales ? [{ href: '/panel/locales', label: 'Locales', icon: IconBuildingStore }] : []),
        { href: '/panel/ajustes', label: 'Ajustes', icon: IconSettings },
    ];
}

/** Flags que exige cada sección; sin ellos, su URL directa vuelve al inicio. */
const SECTION_FLAGS: Array<{ path: string; flags: string[] }> = [
    { path: '/panel/vender', flags: ['ordering', 'pos', 'catalog'] },
    { path: '/panel/pedidos', flags: ['ordering'] },
    { path: '/panel/mesas', flags: ['ordering'] },
    { path: '/panel/cocina', flags: ['ordering', 'kitchen'] },
    { path: '/panel/caja', flags: ['ordering', 'settlement'] },
    { path: '/panel/reportes', flags: ['ordering', 'settlement'] },
    { path: '/panel/delivery', flags: ['ordering', 'delivery'] },
    { path: '/panel/reservas', flags: ['ordering', 'customers'] },
    { path: '/panel/mensajes', flags: ['ordering', 'messaging'] },
    { path: '/panel/clientes', flags: ['ordering', 'customers'] },
    { path: '/panel/inventario', flags: ['catalog', 'inventory'] },
    { path: '/panel/equipo', flags: ['team'] },
];

function Header() {
    return (
        <MarketplaceHeader
            brandAppId="simpleresto"
            homeHref="/panel"
            publicLinks={[]}
            getPanelNavItems={() => []}
            isPanelNavActive={() => false}
            fetchPanelNotifications={async () => []}
            showPrimaryAction={false}
        />
    );
}

export function RestoPanelShell({ children }: { children: ReactNode }) {
    const pathname = usePathname() ?? '/panel';
    const router = useRouter();
    const { state, activeLocation, reload } = useResto();

    /** Quien acepta una invitación todavía no tiene locales: no se lo manda a crear uno. */
    const accepting = typeof window !== 'undefined' && pathname === '/panel/equipo' && new URLSearchParams(window.location.search).has('accept');
    const needsOnboarding = !accepting && state.status === 'ready' && state.context.locations.length === 0;
    const onOnboarding = pathname.startsWith(ONBOARDING_PATH);

    useEffect(() => {
        if (needsOnboarding && !onOnboarding) router.replace(ONBOARDING_PATH);
        if (!needsOnboarding && state.status === 'ready' && onOnboarding) router.replace('/panel');
    }, [needsOnboarding, onOnboarding, router, state.status]);

    const section = SECTION_FLAGS.find((item) => pathname.startsWith(item.path));
    const sectionOff = Boolean(activeLocation && section?.flags.some((flag) => !activeLocation.flags[flag]));
    useEffect(() => {
        if (sectionOff) router.replace('/panel');
    }, [router, sectionOff]);

    if (state.status === 'loading') {
        return (
            <div className="flex min-h-screen flex-col">
                <Header />
                <div className="container-app grid gap-4 py-8" role="status" aria-live="polite">
                    <span className="sr-only">Cargando tu negocio…</span>
                    <SkeletonCard />
                    <SkeletonCard />
                </div>
            </div>
        );
    }

    if (state.status === 'error') {
        return (
            <div className="flex min-h-screen flex-col">
                <Header />
                <div className="container-app max-w-xl py-12">
                    <PanelNotice tone="error">
                        <p className="font-medium">No pudimos cargar tu negocio.</p>
                        <p className="mt-1 text-sm">{state.error.message}</p>
                    </PanelNotice>
                    <PanelButton className="mt-4" variant="secondary" onClick={() => void reload()}>
                        Reintentar
                    </PanelButton>
                </div>
            </div>
        );
    }

    if (accepting) return <div className="flex min-h-screen flex-col"><Header />{children}</div>;

    if (needsOnboarding || onOnboarding) {
        // Onboarding a pantalla completa: aún no hay local que operar.
        return (
            <div className="flex min-h-screen flex-col">
                <Header />
                {onOnboarding ? children : null}
            </div>
        );
    }

    const { context } = state;
    const shell = (
        <ShellFrame userName={context.user.name?.trim() || context.business.name} role={context.role} drawerTitle={activeLocation?.name ?? 'SimpleResto'}>
            {sectionOff ? null : children}
        </ShellFrame>
    );
    // Pedidos en vivo para todo el panel (badge, avisos), solo si el módulo está activo.
    return activeLocation?.flags.ordering
        ? <LiveOrdersProvider key={activeLocation.id} locationId={activeLocation.id}>{shell}</LiveOrdersProvider>
        : shell;
}

function ShellFrame({ userName, role, drawerTitle, children }: { userName: string; role: keyof typeof ROLE_LABEL; drawerTitle: string; children: ReactNode }) {
    const { state, activeLocation, can } = useResto();
    const manyLocations = state.status === 'ready' && state.context.locations.length > 1;
    const seesSales = can('sales:read');
    const seesCustomers = can('customers:manage');
    const live = useOptionalLiveOrders();
    const newOrders = live?.newOrders ?? 0;
    const hasKitchen = activeLocation?.settings.capabilities.hasKitchen ?? false;
    const hasInventory = activeLocation?.settings.capabilities.hasInventory ?? false;
    const navItems = useMemo(() => buildNavItems(activeLocation?.flags ?? {}, hasKitchen, hasInventory, seesSales, seesCustomers, newOrders, manyLocations), [activeLocation?.flags, hasInventory, hasKitchen, manyLocations, newOrders, seesCustomers, seesSales]);
    return (
        <div className="flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
            <div className="shrink-0">
                <Header />
            </div>
            <PanelShell
                navItems={navItems}
                user={{ name: userName, role: ROLE_LABEL[role] }}
                roleLabel={ROLE_LABEL[role]}
                collapsedStorageKey="simpleresto:panel:collapsed"
                mobileDrawerTitle={drawerTitle}
            >
                <div className="container-app print:hidden"><LocationSwitcher /><OfflineBar /></div>
                {children}
            </PanelShell>
        </div>
    );
}

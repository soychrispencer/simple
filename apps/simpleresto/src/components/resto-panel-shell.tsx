'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { IconCash, IconHome, IconListDetails, IconSettings, IconShoppingBagPlus, IconToolsKitchen2, IconUsers, IconUsersGroup } from '@tabler/icons-react';
import { useAuth } from '@simple/auth';
import { SimpleBar } from '@simple/ui/layout';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { openPanelMobileMenu, PanelButton, PanelHeaderTabs, PanelNotice, PanelShell, SkeletonCard, type PanelCommandItem } from '@simple/ui/panel';
import { AreaTabs } from '@/components/area-tabs';
import { OfflineBar } from '@/components/offline/offline-bar';
import { LocationSwitcher } from '@/components/locations/location-switcher';
import { LiveOrdersProvider, useOptionalLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';
import { buildAreas, findArea, settingsHref, visibleSettings, type NavAreaId } from '@/lib/navigation';

const ROLE_LABEL = { owner: 'Dueño', staff: 'Equipo' } as const;
const ONBOARDING_PATH = '/panel/empezar';

const AREA_ICONS: Record<NavAreaId, typeof IconHome> = { home: IconHome, sell: IconShoppingBagPlus, orders: IconListDetails, menu: IconToolsKitchen2, customers: IconUsers, finance: IconCash, team: IconUsersGroup };

/** Flags que exige cada sección; sin ellos, su URL directa vuelve al inicio. */
const SECTION_FLAGS: Array<{ path: string; flags: string[] }> = [
    { path: '/panel/vender', flags: ['ordering', 'pos', 'catalog'] },
    { path: '/panel/pedidos', flags: ['ordering'] },
    { path: '/panel/mesas', flags: ['ordering'] },
    { path: '/panel/cocina', flags: ['ordering', 'kitchen'] },
    { path: '/panel/caja', flags: ['ordering', 'settlement'] },
    { path: '/panel/reportes', flags: ['ordering', 'settlement'] },
    { path: '/panel/finanzas', flags: ['ordering', 'settlement'] },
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
            appSwitcher
            desktopNavigationAt="lg"
            homeHref="/panel"
            publicLinks={[]}
            getPanelNavItems={() => []}
            isPanelNavActive={() => false}
            fetchPanelNotifications={async () => []}
            notificationSlot={<></>}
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
    const { logout } = useAuth();
    const pathname = usePathname() ?? '/panel';
    const manyLocations = state.status === 'ready' && state.context.locations.length > 1;
    const seesSales = can('sales:read');
    const seesCustomers = can('customers:manage');
    const manages = can('location:manage');
    const live = useOptionalLiveOrders();
    const newOrders = live?.newOrders ?? 0;
    const calls = live?.calls.length ?? 0;
    const flags = activeLocation?.flags;
    const hasKitchen = activeLocation?.settings.capabilities.hasKitchen ?? false;
    const hasInventory = activeLocation?.settings.capabilities.hasInventory ?? false;
    const areas = useMemo(() => buildAreas({ flags: flags ?? {}, hasKitchen, hasInventory, seesSales, seesCustomers, manyLocations }), [flags, hasInventory, hasKitchen, manyLocations, seesCustomers, seesSales]);
    const current = findArea(areas, pathname);
    const badges = { '/panel/pedidos': newOrders, '/panel/mesas': calls };
    const badgeOf = (tabs: Array<{ href: string }>) => tabs.reduce((sum, tab) => sum + ((badges as Record<string, number>)[tab.href] ?? 0), 0);
    const navItems = [
        ...areas.map((area) => ({ href: area.tabs[0].href, label: area.label, icon: AREA_ICONS[area.id], badge: badgeOf(area.tabs) ? String(badgeOf(area.tabs)) : undefined })),
        { href: '/panel/ajustes', label: 'Configuración', icon: IconSettings, section: 'Configuración', sectionHidden: true },
    ];
    const activeHref = current ? current.area.tabs[0].href : pathname.startsWith('/panel/ajustes') ? '/panel/ajustes' : null;
    const commands = useMemo<PanelCommandItem[]>(() => [
        ...areas.flatMap((area) => area.tabs.map((tab) => ({ id: tab.href, label: area.tabs.length > 1 && tab.label === 'Todos' ? 'Todos los pedidos' : tab.label, href: tab.href, group: 'Ir a', keywords: `${area.label} ${tab.keywords ?? ''}` }))),
        ...(manages ? visibleSettings(flags ?? {}).flatMap((group) => group.entries.map((entry) => ({ id: entry.id, label: entry.label, href: settingsHref(entry.id), group: 'Configuración', description: group.label, keywords: entry.keywords }))) : []),
    ], [areas, flags, manages]);
    // En el teléfono: lo de todos los días a un toque; el resto, en «Más».
    const daily = areas.filter((area) => area.id === 'home' || area.id === 'sell' || area.id === 'orders' || area.id === 'menu');
    const bottomNav = (
        <SimpleBar
            LinkComponent={Link}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={!daily.some((area) => area.id === current?.area.id)}
            items={daily.map((area) => ({ href: area.tabs[0].href, label: area.label, icon: AREA_ICONS[area.id], active: area.id === current?.area.id }))}
        />
    );
    return (
        <div className="flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
            <div className="shrink-0 lg:hidden"><Header /></div>
            <PanelShell
                navItems={navItems}
                activeHref={activeHref}
                user={{ name: userName, role: ROLE_LABEL[role] }}
                roleLabel={ROLE_LABEL[role]}
                collapsedStorageKey="simpleresto:panel:collapsed"
                footerHref="/"
                footerLabel="Volver al sitio"
                mobileDrawerTitle={drawerTitle}
                bottomNav={bottomNav}
                frame={{ appId: 'simpleresto', onLogout: () => void logout() }}
                commandPalette={{ items: commands, placeholder: 'Buscar una sección o un ajuste…' }}
            >
                <div className="container-app print:hidden">
                    <div className="rn-bar"><LocationSwitcher /></div>
                    <OfflineBar />
                </div>
                <PanelHeaderTabs tabs={current && current.area.tabs.length > 1 && pathname === current.tab.href ? <AreaTabs area={current.area} activeHref={current.tab.href} badges={badges} /> : null}>
                    <div className="rn-content">{children}</div>
                </PanelHeaderTabs>
            </PanelShell>
        </div>
    );
}

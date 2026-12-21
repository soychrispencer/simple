'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { IconArmchair, IconHome, IconListDetails, IconReceipt, IconSettings } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { PanelButton, PanelNotice, PanelShell, SkeletonCard } from '@simple/ui/panel';
import { LiveOrdersProvider, useOptionalLiveOrders } from '@/components/live-orders-context';
import { useResto } from '@/components/resto-context';

const ROLE_LABEL = { owner: 'Dueño', staff: 'Equipo' } as const;
const ONBOARDING_PATH = '/panel/empezar';

/**
 * Navegación por flags (ADR-021): cada módulo aparece solo si su flag está
 * activo en el local. Cocina y Caja se suman en fases siguientes.
 */
function buildNavItems(flags: Record<string, boolean>, newOrders: number) {
    return [
        { href: '/panel', label: 'Inicio', icon: IconHome },
        ...(flags.ordering ? [
            { href: '/panel/pedidos', label: 'Pedidos', icon: IconListDetails, badge: newOrders > 0 ? String(newOrders) : undefined },
            { href: '/panel/mesas', label: 'Mesas', icon: IconArmchair },
        ] : []),
        ...(flags.catalog ? [{ href: '/panel/menu', label: 'Menú', icon: IconReceipt }] : []),
        { href: '/panel/ajustes', label: 'Ajustes', icon: IconSettings },
    ];
}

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

    const needsOnboarding = state.status === 'ready' && state.context.locations.length === 0;
    const onOnboarding = pathname.startsWith(ONBOARDING_PATH);

    useEffect(() => {
        if (needsOnboarding && !onOnboarding) router.replace(ONBOARDING_PATH);
        if (!needsOnboarding && state.status === 'ready' && onOnboarding) router.replace('/panel');
    }, [needsOnboarding, onOnboarding, router, state.status]);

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
            {children}
        </ShellFrame>
    );
    // Pedidos en vivo para todo el panel (badge, avisos), solo si el módulo está activo.
    return activeLocation?.flags.ordering
        ? <LiveOrdersProvider key={activeLocation.id} locationId={activeLocation.id}>{shell}</LiveOrdersProvider>
        : shell;
}

function ShellFrame({ userName, role, drawerTitle, children }: { userName: string; role: keyof typeof ROLE_LABEL; drawerTitle: string; children: ReactNode }) {
    const { activeLocation } = useResto();
    const live = useOptionalLiveOrders();
    const newOrders = live?.newOrders ?? 0;
    const navItems = useMemo(() => buildNavItems(activeLocation?.flags ?? {}, newOrders), [activeLocation?.flags, newOrders]);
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
                {children}
            </PanelShell>
        </div>
    );
}

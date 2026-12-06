'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { IconHome, IconSettings } from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { PanelButton, PanelNotice, PanelShell, SkeletonCard } from '@simple/ui/panel';
import { useResto } from '@/components/resto-context';

const ROLE_LABEL = { owner: 'Dueño', staff: 'Equipo' } as const;
const ONBOARDING_PATH = '/panel/empezar';

/**
 * Navegación base de T0. Vender, Pedidos, Cocina y Menú aparecen aquí cuando su
 * flag esté liberado (ADR-021); hoy ninguno lo está, así que no se muestran.
 */
const NAV_ITEMS = [
    { href: '/panel', label: 'Inicio', icon: IconHome },
    { href: '/panel/ajustes', label: 'Ajustes', icon: IconSettings },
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
    return (
        <div className="flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
            <div className="shrink-0">
                <Header />
            </div>
            <PanelShell
                navItems={NAV_ITEMS}
                user={{ name: context.user.name?.trim() || context.business.name, role: ROLE_LABEL[context.role] }}
                roleLabel={ROLE_LABEL[context.role]}
                collapsedStorageKey="simpleresto:panel:collapsed"
                mobileDrawerTitle={activeLocation?.name ?? 'SimpleResto'}
            >
                {children}
            </PanelShell>
        </div>
    );
}

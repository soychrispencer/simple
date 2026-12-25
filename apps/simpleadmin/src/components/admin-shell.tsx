'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
    IconArrowLeft,
    IconInbox,
    IconLayoutDashboard,
    IconSettings,
    IconSpeakerphone,
    IconUsers,
} from '@tabler/icons-react';
import { MarketplaceHeader } from '@simple/marketplace-header';
import { SimpleBar } from '@simple/ui/layout';
import { PanelPageFrame, PanelShell } from '@simple/ui/panel';
import { logoutAdmin, type AdminSessionUser } from '@/lib/api';

const ADMIN_NAV_BASE = [
    { href: '/', label: 'Inicio', shortLabel: 'Inicio', icon: IconLayoutDashboard },
    { href: '/cuentas', label: 'Cuentas', shortLabel: 'Cuentas', icon: IconUsers },
    { href: '/operacion', label: 'Operación', shortLabel: 'Operación', icon: IconInbox },
];

const ADMIN_NAV_SUPERADMIN = [
    ...ADMIN_NAV_BASE,
    { href: '/crecimiento', label: 'Crecimiento', shortLabel: 'Crecer', icon: IconSpeakerphone },
    { href: '/configuracion', label: 'Configuración', shortLabel: 'Ajustes', icon: IconSettings },
];

function adminRoleLabel(role: AdminSessionUser['role']) {
    return role === 'superadmin' ? 'Superadmin' : 'Admin';
}

function resolveSectionHref(pathname: string): string {
    if (pathname === '/' || pathname.startsWith('/resumen') || pathname.startsWith('/uso') || pathname.startsWith('/sistema')) {
        return '/';
    }
    if (pathname.startsWith('/cuentas') || pathname.startsWith('/planes')) {
        return '/cuentas';
    }
    if (
        pathname.startsWith('/operacion')
        || pathname.startsWith('/conversaciones')
        || pathname.startsWith('/publicaciones')
        || pathname.startsWith('/fans')
        || pathname.startsWith('/tickets')
        || pathname.startsWith('/tiendas')
    ) {
        return '/operacion';
    }
    if (pathname.startsWith('/crecimiento') || pathname.startsWith('/publicidad') || pathname.startsWith('/novedades')) {
        return '/crecimiento';
    }
    if (pathname.startsWith('/configuracion') || pathname.startsWith('/integraciones') || pathname.startsWith('/demo')) {
        return '/configuracion';
    }
    return '/';
}

function isPanelNavActive(pathname: string, href: string) {
    return resolveSectionHref(pathname) === href;
}

function getPlatformUrl() {
    if (typeof window === 'undefined') {
        return process.env.NEXT_PUBLIC_PLATFORM_URL || 'https://simpleplataforma.app';
    }

    const configured = process.env.NEXT_PUBLIC_PLATFORM_URL?.trim();
    if (configured) {
        return configured;
    }

    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://localhost:3001';
    }

    return 'https://simpleplataforma.app';
}

export function AdminShell({ children, user }: { children: ReactNode; user: AdminSessionUser }) {
    const router = useRouter();
    const pathname = usePathname() || '/';
    const roleLabel = adminRoleLabel(user.role);
    const platformUrl = getPlatformUrl();
    const adminNav = user.role === 'superadmin' ? ADMIN_NAV_SUPERADMIN : ADMIN_NAV_BASE;
    const activeSectionHref = resolveSectionHref(pathname);

    const handleLogout = async () => {
        await logoutAdmin();
        window.location.href = platformUrl;
        router.refresh();
    };

    const barItems = adminNav.map((item) => ({
        href: item.href,
        label: item.shortLabel,
        icon: item.icon,
        active: activeSectionHref === item.href,
    }));

    return (
        <div className="min-h-dvh bg-(--bg) text-(--fg)">
            <div className="lg:hidden"><MarketplaceHeader
                brandAppId="simpleadmin"
                appSwitcher
                publicLinks={[]}
                getPanelNavItems={() => adminNav}
                isPanelNavActive={isPanelNavActive}
                fetchPanelNotifications={async () => []}
                homeHref="/"
                showPrimaryAction={false}
                onLogout={handleLogout}
            /></div>

            <PanelShell
                navItems={adminNav}
                activePathname={activeSectionHref}
                user={{
                    name: user.name || 'Administrador',
                    role: roleLabel,
                    avatar: user.avatar ?? undefined,
                }}
                roleLabel={roleLabel}
                collapsedStorageKey="simpleadmin:sidebar:collapsed"
                footerHref={platformUrl}
                footerLabel="Ir a Simple"
                footerIcon={IconArrowLeft}
                showVerificationBanner={false}
                mobileDrawerTitle="Administración"
                frame={{ appId: 'simpleadmin', onLogout: () => void handleLogout() }}
                bottomNav={<SimpleBar items={barItems} LinkComponent={Link} ariaLabel="Navegación de administración" />}
            >
                <PanelPageFrame>{children}</PanelPageFrame>
            </PanelShell>
        </div>
    );
}

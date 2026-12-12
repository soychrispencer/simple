'use client';

import type { ReactNode, ComponentType } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { IconSearch, IconSettings, IconX } from '@tabler/icons-react';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { Sidebar, type NavItem, type UserInfo } from '../sidebar/app-sidebar';
import { resolveActiveNavHref } from './resolve-active-nav';
import { PanelGroupedNavList } from './panel-grouped-nav-list';
import { PanelCommandPalette, openPanelCommandPalette, type PanelCommandPaletteProps } from './panel-command-palette';

type TablerIcon = ComponentType<{ size?: number; stroke?: number }>;

export const PANEL_MOBILE_MENU_EVENT = 'simple:panel-mobile-open';

/** Abre el menú completo del panel en el celular (botón «Más» de la barra inferior). */
export function openPanelMobileMenu(eventName: string = PANEL_MOBILE_MENU_EVENT) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName));
}

export type PanelShellProps = {
    children: ReactNode;
    navItems: NavItem[];
    user: UserInfo;
    roleLabel: string;
    collapsedStorageKey: string;
    footerHref?: string | null;
    footerLabel?: string;
    footerIcon?: TablerIcon;
    bottomNav?: ReactNode;
    chromeEnabled?: boolean;
    showVerificationBanner?: boolean;
    isVerified?: boolean;
    mobileMenuEventName?: string;
    mobileDrawerTitle?: string;
    /** Override pathname for SPA panels (e.g. `/?section=home`). */
    activePathname?: string;
    /** Override del ítem activo en sidebar y drawer (p. ej. desde `panelSectionHref`). */
    activeHref?: string | null;
    /** Si se entrega, la tarjeta con la foto y el nombre abre «Mi cuenta» (escritorio y celular). */
    accountHref?: string | null;
    /** Texto de la tarjeta de la foto (por defecto «Mi cuenta»). */
    accountLabel?: string;
    /** Buscador rápido (Ctrl+K): secciones, ajustes y búsqueda remota opcional. */
    commandPalette?: PanelCommandPaletteProps | null;
    /** Reemplaza la tarjeta de la cuenta en el menú lateral y el del celular (p. ej. ingreso para visitas). */
    accountSlot?: ReactNode;
    /** Estilo del menú lateral de escritorio: `card` (por defecto) o `plain` (solo la lista). */
    sidebarVariant?: 'card' | 'plain';
};

function PanelNavList({
    items,
    activeHref,
    onNavigate,
}: {
    items: NavItem[];
    activeHref: string | null;
    onNavigate?: () => void;
}) {
    return (
        <div className="pr-1">
            <PanelGroupedNavList items={items} activeHref={activeHref} onNavigate={onNavigate} />
        </div>
    );
}

function PanelUserAvatar({ user, sizeClass = 'h-8 w-8 rounded-[10px]' }: { user: UserInfo; sizeClass?: string }) {
    const userName = user?.name?.trim() || 'Usuario';
    const userInitial = userName.charAt(0).toUpperCase();
    const className = `flex ${sizeClass} items-center justify-center overflow-hidden text-sm font-semibold`;
    const avatarSrc = resolveAccountAvatarUrl(user.avatar);
    const [imageFailed, setImageFailed] = useState(false);

    useEffect(() => {
        setImageFailed(false);
    }, [avatarSrc]);

    if (avatarSrc && !imageFailed) {
        return (
            <span className={className} style={{ background: 'var(--bg-muted)' }}>
                <img
                    src={avatarSrc}
                    alt=""
                    className="h-full w-full object-cover"
                    onError={() => setImageFailed(true)}
                />
            </span>
        );
    }
    return (
        <span className={className} style={{ background: 'var(--bg-muted)', color: 'var(--fg)' }}>
            {userInitial}
        </span>
    );
}

export function PanelShell({
    children,
    navItems,
    user,
    roleLabel,
    collapsedStorageKey,
    footerHref = null,
    footerLabel = 'Mi cuenta',
    footerIcon,
    bottomNav,
    chromeEnabled = true,
    showVerificationBanner = true,
    isVerified = true,
    mobileMenuEventName = PANEL_MOBILE_MENU_EVENT,
    mobileDrawerTitle = 'Mi panel',
    activePathname,
    activeHref: activeHrefOverride,
    accountHref = null,
    accountLabel = 'Mi cuenta',
    commandPalette = null,
    accountSlot,
    sidebarVariant = 'card',
}: PanelShellProps) {
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const routerPathname = usePathname() ?? '';
    const pathname = activePathname ?? routerPathname;
    const activeHref = useMemo(
        () => activeHrefOverride ?? resolveActiveNavHref(pathname, navItems),
        [activeHrefOverride, pathname, navItems],
    );
    const showChrome = chromeEnabled;
    const hasBottomNav = showChrome && bottomNav != null;
    const userName = user?.name?.trim() || 'Usuario';

    useEffect(() => {
        const storedCollapsed = window.localStorage.getItem(collapsedStorageKey);
        if (storedCollapsed === '1') setCollapsed(true);
    }, [collapsedStorageKey]);

    useEffect(() => {
        window.localStorage.setItem(collapsedStorageKey, collapsed ? '1' : '0');
    }, [collapsed, collapsedStorageKey]);

    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!showChrome) return;

        const onOpenPanelMenu = () => setMobileOpen(true);
        window.addEventListener(mobileMenuEventName, onOpenPanelMenu);
        return () => window.removeEventListener(mobileMenuEventName, onOpenPanelMenu);
    }, [mobileMenuEventName, showChrome]);

    const footer = useMemo(() => {
        if (!footerHref) return null;
        return {
            href: footerHref,
            label: footerLabel,
            icon: footerIcon,
        };
    }, [footerHref, footerIcon, footerLabel]);
    const FooterIcon = footer?.icon;

    return (
        <div className="flex min-h-[calc(100vh-64px)] w-full">
            {showChrome ? (
                <Sidebar
                    navItems={navItems}
                    user={{ ...user, name: userName, role: roleLabel }}
                    collapsed={collapsed}
                    onToggle={() => setCollapsed((prev) => !prev)}
                    activeHref={activeHref}
                    footerHref={footer?.href}
                    footerLabel={footer?.label}
                    footerIcon={footer?.icon}
                    accountHref={accountHref}
                    accountLabel={accountLabel}
                    onSearchClick={commandPalette ? openPanelCommandPalette : undefined}
                    accountSlot={accountSlot}
                    variant={sidebarVariant}
                />
            ) : null}

            {showChrome && mobileOpen ? (
                <div className="fixed inset-0 z-[60] lg:hidden">
                    <button
                        type="button"
                        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
                        aria-label="Cerrar menú del panel"
                        onClick={() => setMobileOpen(false)}
                    />
                    <aside className="absolute left-0 top-0 h-full w-[min(340px,88vw)] p-3">
                        <div
                            className="flex h-full flex-col rounded-card border p-3"
                            style={{
                                borderColor: 'var(--border)',
                                background: 'var(--surface)',
                                boxShadow: 'var(--shadow-md)',
                            }}
                        >
                            <div className="mb-3 flex items-center justify-between gap-2 px-1">
                                <span className="text-sm" style={{ color: 'var(--fg-muted)' }}>
                                    {mobileDrawerTitle} · {roleLabel}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setMobileOpen(false)}
                                    className="flex h-8 w-8 items-center justify-center rounded-[10px] border transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
                                    style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                    aria-label="Cerrar menú"
                                >
                                    <IconX size={15} />
                                </button>
                            </div>

                            {accountSlot ? (
                                <div className="mb-3">{accountSlot}</div>
                            ) : accountHref ? (
                                <Link
                                    href={accountHref}
                                    onClick={() => setMobileOpen(false)}
                                    className="mb-3 flex items-center gap-2.5 rounded-xl border p-2.5 transition-colors hover:bg-[var(--bg-subtle)]"
                                    style={{ borderColor: 'var(--border)' }}
                                >
                                    <PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm" style={{ color: 'var(--fg)' }}>
                                            {userName}
                                        </span>
                                        <span className="block truncate text-xs" style={{ color: 'var(--fg-muted)' }}>
                                            {accountLabel} · {roleLabel}
                                        </span>
                                    </span>
                                    <IconSettings size={16} stroke={1.8} className="shrink-0" style={{ color: 'var(--fg-muted)' }} aria-hidden />
                                </Link>
                            ) : (
                                <div
                                    className="mb-3 flex items-center gap-2.5 rounded-xl border p-2.5"
                                    style={{ borderColor: 'var(--border)' }}
                                >
                                    <PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm" style={{ color: 'var(--fg)' }}>
                                            {userName}
                                        </span>
                                        <span
                                            className="mt-1 inline-flex rounded-[5px] border px-1.5 py-[0.2rem] text-[10px] font-medium uppercase tracking-[0.04em]"
                                            style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                        >
                                            {roleLabel}
                                        </span>
                                    </span>
                                </div>
                            )}

                            {commandPalette ? (
                                <button
                                    type="button"
                                    onClick={() => { setMobileOpen(false); openPanelCommandPalette(); }}
                                    className="mb-3 flex h-10 w-full items-center gap-2 rounded-[10px] border px-2.5 text-sm transition-colors hover:bg-[var(--bg-subtle)]"
                                    style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                                >
                                    <IconSearch size={15} stroke={1.9} aria-hidden />
                                    Buscar
                                </button>
                            ) : null}

                            <PanelNavList
                                items={navItems}
                                activeHref={activeHref}
                                onNavigate={() => setMobileOpen(false)}
                            />

                            {footer ? (
                                <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
                                    <Link
                                        href={footer.href}
                                        onClick={() => setMobileOpen(false)}
                                        className="group flex h-10 items-center gap-2 rounded-[10px] border px-2.5 transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
                                        style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                                    >
                                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-muted)]">
                                            {FooterIcon ? <FooterIcon size={13} stroke={1.9} /> : null}
                                        </span>
                                        <span className="text-sm">{footer.label}</span>
                                    </Link>
                                </div>
                            ) : null}
                        </div>
                    </aside>
                </div>
            ) : null}

            <section className="min-w-0 flex-1 overflow-x-clip">
                {showVerificationBanner && !isVerified ? (
                    <div
                        className="flex items-center justify-between border-b px-4 py-3"
                        style={{ background: 'var(--color-warning-subtle)', borderColor: 'rgba(217, 119, 6, 0.3)' }}
                    >
                        <div className="flex flex-1 items-center gap-3">
                            <div className="text-lg">⚠️</div>
                            <div className="flex-1">
                                <p className="text-sm font-medium" style={{ color: 'var(--fg)' }}>
                                    Tu email aún no está verificado
                                </p>
                                <p className="mt-1 text-xs" style={{ color: 'var(--fg-muted)' }}>
                                    Revisa tu bandeja de entrada para confirmar tu email y desbloquear todas las funciones.
                                </p>
                            </div>
                        </div>
                    </div>
                ) : null}

                <div className={`panel-content-frame panel-surface-dense min-w-0 overflow-x-clip pt-3 ${hasBottomNav ? 'pb-24 lg:pb-0' : ''}`}>{children}</div>
            </section>

            {hasBottomNav ? bottomNav : null}
            {commandPalette ? <PanelCommandPalette {...commandPalette} /> : null}
        </div>
    );
}

'use client';

import type { ReactNode, ComponentType } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { IconSearch, IconSettings, IconX } from '@tabler/icons-react';
import type { SimpleAppId } from '@simple/config';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { Sidebar, type NavItem, type UserInfo } from '../sidebar/app-sidebar';
import { resolveActiveNavHref } from './resolve-active-nav';
import { PanelFrameSidebar } from './panel-frame-sidebar';
import { PanelGroupedNavList } from './panel-grouped-nav-list';
import { PanelCommandPalette, openPanelCommandPalette, type PanelCommandPaletteProps } from './panel-command-palette';

type TablerIcon = ComponentType<{ size?: number; stroke?: number }>;

/** Aviso de quien envuelve al panel: se muestra al final del contenido, dentro del marco. */
export const PanelShellNotice = createContext<ReactNode>(null);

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
    /** Buscador rápido (Ctrl+K). Si no se entrega, busca entre las secciones del menú; con `null` no se muestra. */
    commandPalette?: PanelCommandPaletteProps | null;
    /** Reemplaza la tarjeta de la cuenta en el menú lateral y el del celular (p. ej. ingreso para visitas). */
    accountSlot?: ReactNode;
    /** Estilo del menú lateral de escritorio: `card` (por defecto) o `plain` (solo la lista). */
    sidebarVariant?: 'card' | 'plain';
    /** Marco negro de computador con el menú a la izquierda (identidad 2026). Reemplaza al menú lateral y al encabezado. */
    frame?: { appId: SimpleAppId; notificationSlot?: ReactNode; onLogout?: () => void; brandHref?: string; tools?: ReactNode; context?: ReactNode };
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

function PanelUserAvatar({ user, sizeClass = 'h-8 w-8 rounded-button' }: { user: UserInfo; sizeClass?: string }) {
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
            <span className={`${className ?? ''} bg-(--bg-muted)`}>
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
        <span className={`${className ?? ''} bg-(--bg-muted) text-(--fg)`}>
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
    commandPalette: commandPaletteProp,
    accountSlot,
    sidebarVariant = 'card',
    frame,
}: PanelShellProps) {
    const notice = useContext(PanelShellNotice);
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
    const commandPalette = useMemo<PanelCommandPaletteProps | null>(() => {
        if (commandPaletteProp !== undefined) return commandPaletteProp;
        if (!frame || navItems.length === 0) return null;
        return {
            items: navItems.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' })),
            placeholder: 'Buscar una sección',
        };
    }, [commandPaletteProp, frame, navItems]);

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
        <div className={`flex min-h-[calc(100vh-64px)] w-full ${showChrome && frame ? 'simple-frame' : ''}`}>
            {showChrome && frame ? (
                <PanelFrameSidebar
                    appId={frame.appId}
                    navItems={navItems}
                    activeHref={activeHref}
                    avatar={<PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} sizeClass="h-10 w-10 shrink-0 rounded-full" />}
                    userName={userName}
                    roleLabel={roleLabel}
                    accountHref={accountHref}
                    onSearch={commandPalette ? openPanelCommandPalette : undefined}
                    notificationSlot={frame.notificationSlot}
                    siteHref={footer?.href}
                    siteLabel={footer?.label}
                    onLogout={frame.onLogout}
                    brandHref={frame.brandHref}
                    accountSlot={accountSlot}
                    tools={frame.tools}
                    context={frame.context}
                />
            ) : showChrome ? (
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
                        className="absolute inset-0 modal-overlay"
                        aria-label="Cerrar menú del panel"
                        onClick={() => setMobileOpen(false)}
                    />
                    <aside className="panel-mobile-menu absolute left-0 top-0 h-full w-[min(340px,88vw)] p-3">
                        <div
                            className="flex h-full flex-col rounded-card border p-3 bg-(--surface) shadow-md border-(--border)"
                        >
                            <div className="mb-3 flex items-center justify-between gap-2 px-1">
                                <span className="text-sm text-(--fg-muted)">
                                    {mobileDrawerTitle}, {roleLabel}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setMobileOpen(false)}
                                    className="simple-round simple-round--muted"
                                    aria-label="Cerrar menú"
                                >
                                    <IconX size={20} />
                                </button>
                            </div>

                            {accountSlot ? (
                                <div className="mb-3">{accountSlot}</div>
                            ) : accountHref ? (
                                <Link
                                    href={accountHref}
                                    onClick={() => setMobileOpen(false)}
                                    className="mb-3 flex shrink-0 items-center gap-3 rounded-card bg-(--bg-subtle) p-3"
                                >
                                    <PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm text-(--fg)">
                                            {userName}
                                        </span>
                                        <span className="block truncate text-xs text-(--fg-muted)">
                                            {accountLabel}, {roleLabel}
                                        </span>
                                    </span>
                                    <IconSettings size={16} stroke={1.8} className="shrink-0 text-(--fg-muted)" aria-hidden />
                                </Link>
                            ) : (
                                <div
                                    className="mb-3 flex shrink-0 items-center gap-3 rounded-card bg-(--bg-subtle) p-3"
                                >
                                    <PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm text-(--fg)">
                                            {userName}
                                        </span>
                                        <span
                                            className="mt-1 inline-flex rounded-md border px-1.5 py-[0.2rem] text-2xs font-medium uppercase tracking-[0.04em] text-(--fg-muted) border-(--border)"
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
                                    className="mb-3 flex h-12 w-full shrink-0 items-center gap-3 rounded-button bg-(--bg-subtle) px-4 text-base text-(--fg-muted)"
                                >
                                    <IconSearch size={20} aria-hidden />
                                    Buscar
                                </button>
                            ) : null}

                            <PanelNavList
                                items={navItems}
                                activeHref={activeHref}
                                onNavigate={() => setMobileOpen(false)}
                            />

                            {footer ? (
                                <div className="mt-3 border-t pt-3 border-(--border)">
                                    <Link
                                        href={footer.href}
                                        onClick={() => setMobileOpen(false)}
                                        className="group flex h-10 items-center gap-2 rounded-button border px-2.5 transition-colors hover:bg-(--bg-subtle) hover:border-(--border-strong) hover:text-(--fg) border-(--border) text-(--fg-secondary)"
                                    >
                                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-(--bg-muted)">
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
                        className="flex items-center justify-between border-b px-4 py-3 bg-(--color-warning-subtle) border-[rgba(217,119,6,0.3)]"
                    >
                        <div className="flex flex-1 items-center gap-3">
                            <div className="text-lg">⚠️</div>
                            <div className="flex-1">
                                <p className="text-sm font-medium text-(--fg)">
                                    Tu email aún no está verificado
                                </p>
                                <p className="mt-1 text-xs text-(--fg-muted)">
                                    Revisa tu bandeja de entrada para confirmar tu email y desbloquear todas las funciones.
                                </p>
                            </div>
                        </div>
                    </div>
                ) : null}

                <div className={`panel-content-frame panel-surface-dense min-w-0 overflow-x-clip pt-3 ${hasBottomNav ? 'panel-content-frame--bar pb-24 lg:pb-0' : ''}`}>
                    {children}
                    {notice ? <div className="container-app pb-8">{notice}</div> : null}
                </div>
            </section>

            {hasBottomNav ? bottomNav : null}
            {commandPalette ? <PanelCommandPalette {...commandPalette} /> : null}
        </div>
    );
}

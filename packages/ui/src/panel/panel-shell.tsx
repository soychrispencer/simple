'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { IconSearch, IconUser, IconX } from '@tabler/icons-react';
import type { SimpleAppId } from '@simple/config';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { resolveActiveNavHref } from './resolve-active-nav';
import { PanelFrameSidebar } from './panel-frame-sidebar';
import { PanelFrameTools } from './panel-frame-tools';
import { PanelAccountActions } from './panel-account-actions';
import { PanelNavItems, type NavItem, type UserInfo } from './panel-nav-items';
import { PanelCommandPalette, openPanelCommandPalette, type PanelCommandPaletteProps } from './panel-command-palette';

/** Aviso de quien envuelve al panel: se muestra al final del contenido, dentro del marco. */
export const PanelShellNotice = createContext<ReactNode>(null);

export const PANEL_MOBILE_MENU_EVENT = 'simple:panel-mobile-open';

/** Abre el menú completo del panel en el celular (botón «Más» de la barra inferior). */
export function openPanelMobileMenu(eventName: string = PANEL_MOBILE_MENU_EVENT) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(eventName));
}

/** Dónde se recuerda si la persona achicó el menú. */
export const panelCollapsedKey = (appId: SimpleAppId) => `${appId}:panel:collapsed`;

export type PanelShellProps = {
    children: ReactNode;
    navItems: NavItem[];
    user: UserInfo;
    roleLabel: string;
    footerHref?: string | null;
    footerLabel?: string;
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
    /** Dirección de «Tu cuenta», dentro del menú que se abre al tocar tu foto. */
    accountHref?: string | null;
    /** Texto de esa opción (por defecto «Tu cuenta»). */
    accountLabel?: string;
    /** Buscador rápido (Ctrl+K). Si no se entrega, busca entre las secciones del menú; con `null` no se muestra. */
    commandPalette?: PanelCommandPaletteProps | null;
    /** Reemplaza la tarjeta de la cuenta en el menú lateral y el del celular (p. ej. ingreso para visitas). */
    accountSlot?: ReactNode;
    /** Marco de computador: el menú a la izquierda; avisos, claro u oscuro y cuenta arriba a la derecha del contenido. */
    frame: { appId: SimpleAppId; notificationSlot?: ReactNode; onLogout?: () => void; tools?: ReactNode; context?: ReactNode };
};

/** La foto, o el mismo ícono que en el encabezado del sitio. */
function PanelUserAvatar({ user }: { user: UserInfo }) {
    const avatarSrc = resolveAccountAvatarUrl(user.avatar);
    const [imageFailed, setImageFailed] = useState(false);

    useEffect(() => {
        setImageFailed(false);
    }, [avatarSrc]);

    if (avatarSrc && !imageFailed) {
        return <img src={avatarSrc} alt="" className="size-full object-cover" onError={() => setImageFailed(true)} />;
    }
    return <IconUser size={20} stroke={1.8} aria-hidden />;
}

export function PanelShell({
    children,
    navItems,
    user,
    roleLabel,
    footerHref = null,
    footerLabel = 'Mi cuenta',
    bottomNav,
    chromeEnabled = true,
    showVerificationBanner = true,
    isVerified = true,
    mobileMenuEventName = PANEL_MOBILE_MENU_EVENT,
    mobileDrawerTitle = 'Mi panel',
    activePathname,
    activeHref: activeHrefOverride,
    accountHref = null,
    accountLabel = 'Tu cuenta',
    commandPalette: commandPaletteProp,
    accountSlot,
    frame,
}: PanelShellProps) {
    const collapsedStorageKey = panelCollapsedKey(frame.appId);
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const routerPathname = usePathname() ?? '';
    const pathname = activePathname ?? routerPathname;
    // La invitación a completar la cuenta espera en Inicio; en el resto se trabaja sin interrupciones.
    const pendingNotice = useContext(PanelShellNotice);
    const notice = pathname === '/panel' ? pendingNotice : null;
    const activeHref = useMemo(
        () => activeHrefOverride ?? resolveActiveNavHref(pathname, navItems),
        [activeHrefOverride, pathname, navItems],
    );
    const showChrome = chromeEnabled;
    const hasBottomNav = showChrome && bottomNav != null;
    const userName = user?.name?.trim() || 'Usuario';
    const commandPalette = useMemo<PanelCommandPaletteProps | null>(() => {
        if (commandPaletteProp !== undefined) return commandPaletteProp;
        if (navItems.length === 0) return null;
        return {
            items: navItems.map((item) => ({ id: item.href, label: item.label, href: item.href, group: 'Ir a' })),
            placeholder: 'Buscar una sección',
        };
    }, [commandPaletteProp, navItems]);

    // Antes de pintar, para que el menú achicado no se vea abierto un instante.
    useLayoutEffect(() => {
        const storedCollapsed = window.localStorage.getItem(collapsedStorageKey);
        if (storedCollapsed === '1') setCollapsed(true);
    }, [collapsedStorageKey]);

    const toggleCollapsed = () => {
        window.localStorage.setItem(collapsedStorageKey, collapsed ? '0' : '1');
        setCollapsed(!collapsed);
    };

    useEffect(() => {
        setMobileOpen(false);
    }, [pathname]);

    useEffect(() => {
        if (!mobileOpen) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setMobileOpen(false);
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [mobileOpen]);

    useEffect(() => {
        if (!showChrome) return;

        const onOpenPanelMenu = () => setMobileOpen(true);
        window.addEventListener(mobileMenuEventName, onOpenPanelMenu);
        return () => window.removeEventListener(mobileMenuEventName, onOpenPanelMenu);
    }, [mobileMenuEventName, showChrome]);

    const avatar = <PanelUserAvatar user={{ ...user, name: userName, role: roleLabel }} />;

    return (
        <div className={`flex min-h-[calc(100vh-64px)] w-full ${showChrome ? 'simple-frame' : ''}`} data-collapsed={collapsed || undefined} data-bell={frame.notificationSlot ? '' : undefined}>
            {showChrome ? (
                <PanelFrameSidebar
                    appId={frame.appId}
                    navItems={navItems}
                    activeHref={activeHref}
                    collapsed={collapsed}
                    onToggleCollapsed={toggleCollapsed}
                    onSearch={commandPalette ? openPanelCommandPalette : undefined}
                    guestSlot={accountSlot}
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
                    <aside className="panel-mobile-menu" role="dialog" aria-modal="true" aria-label={mobileDrawerTitle}>
                        <div className="mb-4 flex items-center gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-(--bg-muted)">{avatar}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-semibold">{userName}</span>
                                <span className="block truncate text-sm text-(--fg-muted)">{roleLabel}</span>
                            </span>
                            <button type="button" onClick={() => setMobileOpen(false)} className="simple-round simple-round--muted" aria-label="Cerrar menú">
                                <IconX size={20} aria-hidden />
                            </button>
                        </div>
                        {accountSlot ? <div className="mb-4">{accountSlot}</div> : null}
                        {frame.context ? <div className="mb-4">{frame.context}</div> : null}
                        <nav aria-label="Secciones">
                            {commandPalette ? (
                                <button type="button" onClick={() => { setMobileOpen(false); openPanelCommandPalette(); }} className="simple-side__item">
                                    <IconSearch size={20} stroke={1.8} aria-hidden />
                                    Buscar
                                </button>
                            ) : null}
                            <PanelNavItems items={navItems} activeHref={activeHref} onNavigate={() => setMobileOpen(false)} />
                        </nav>
                        <div className="mt-3 border-t border-(--border) pt-3">
                            <PanelAccountActions
                                accountHref={accountSlot ? null : accountHref}
                                accountLabel={accountLabel}
                                siteHref={footerHref}
                                siteLabel={footerLabel}
                                onLogout={accountSlot ? undefined : frame.onLogout}
                                onNavigate={() => setMobileOpen(false)}
                            />
                        </div>
                    </aside>
                </div>
            ) : null}

            <section className="relative min-w-0 flex-1 overflow-x-clip">
                {showChrome ? (
                    <PanelFrameTools
                        notificationSlot={frame.notificationSlot}
                        avatar={avatar}
                        userName={userName}
                        roleLabel={roleLabel}
                        accountHref={accountHref}
                        accountLabel={accountLabel}
                        siteHref={footerHref}
                        siteLabel={footerLabel}
                        onLogout={frame.onLogout}
                        context={frame.context}
                        tools={frame.tools}
                        guestSlot={accountSlot}
                    />
                ) : null}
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

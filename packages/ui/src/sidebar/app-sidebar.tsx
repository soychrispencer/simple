'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { IconChevronLeft, IconChevronRight, IconSearch, IconSettings, IconUser } from '@tabler/icons-react';
import { resolveAccountAvatarUrl } from '@simple/utils';
import { resolveActiveNavHref } from '../panel/resolve-active-nav';
import { PanelGroupedNavList } from '../panel/panel-grouped-nav-list';

type TablerIcon = ComponentType<{ size?: number; stroke?: number }>;

export interface NavItem {
    href: string;
    label: string;
    icon: TablerIcon;
    badge?: string;
    section?: string;
    /** Grupo sin título: se separa con una línea (p. ej. Configuración al final). */
    sectionHidden?: boolean;
    /** Punto de aviso: falta completar algo en esta sección. */
    attention?: boolean;
}

export interface UserInfo {
    name: string;
    role: string;
    avatar?: string;
}

export interface SidebarProps {
    navItems: NavItem[];
    user: UserInfo;
    collapsed: boolean;
    onToggle?: () => void;
    activeHref?: string | null;
    fixed?: boolean;
    storageKey?: string;
    footerHref?: string | null;
    footerLabel?: string;
    footerIcon?: TablerIcon;
    /** Si se entrega, la tarjeta con la foto y el nombre abre «Mi cuenta». */
    accountHref?: string | null;
    /** Texto de la tarjeta de la foto (por defecto «Mi cuenta»). */
    accountLabel?: string;
    /** Si se entrega, muestra el botón «Buscar» (Ctrl+K). */
    onSearchClick?: () => void;
    /** Reemplaza la tarjeta de la cuenta (p. ej. botones de ingreso para visitas). */
    accountSlot?: ReactNode;
    /** `card` (por defecto): tarjeta con cuenta y colapso. `plain`: solo la lista, sin tarjeta (p. ej. lado social de una app). */
    variant?: 'card' | 'plain';
}

function SidebarAvatar({ user, className = 'w-8 h-8 rounded-[10px]' }: { user: UserInfo; className?: string }) {
    const userName = user?.name || 'Usuario';
    const userInitial = userName.charAt(0).toUpperCase();
    const baseClass = `${className} flex items-center justify-center overflow-hidden text-sm font-semibold`;
    const avatarSrc = resolveAccountAvatarUrl(user.avatar);
    const [imageFailed, setImageFailed] = useState(false);

    useEffect(() => {
        setImageFailed(false);
    }, [avatarSrc]);

    if (avatarSrc && !imageFailed) {
        return (
            <span className={baseClass} style={{ background: 'var(--bg-muted)' }}>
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
        <span className={baseClass} style={{ background: 'var(--bg-muted)', color: 'var(--fg)' }}>
            {userInitial}
        </span>
    );
}

export function Sidebar({
    navItems,
    user,
    collapsed,
    onToggle,
    activeHref = null,
    fixed = false,
    footerHref = null,
    footerLabel = 'Mi cuenta',
    footerIcon,
    accountHref = null,
    accountLabel = 'Mi cuenta',
    onSearchClick,
    accountSlot,
    variant = 'card',
}: SidebarProps) {
    if (variant === 'plain' && !fixed) {
        return (
            <aside className="hidden lg:block w-60 shrink-0 pr-6 pt-4 pb-2">
                <div className="no-scrollbar sticky top-24 flex max-h-[calc(100dvh-7rem)] flex-col overflow-y-auto">
                    <PlainSidebarList navItems={navItems} activeHref={activeHref} />
                </div>
            </aside>
        );
    }
    return (
        <CardSidebar
            navItems={navItems}
            user={user}
            collapsed={collapsed}
            onToggle={onToggle}
            activeHref={activeHref}
            fixed={fixed}
            footerHref={footerHref}
            footerLabel={footerLabel}
            footerIcon={footerIcon}
            accountHref={accountHref}
            accountLabel={accountLabel}
            onSearchClick={onSearchClick}
            accountSlot={accountSlot}
        />
    );
}

function PlainSidebarList({ navItems, activeHref }: { navItems: NavItem[]; activeHref: string | null }) {
    const pathname = usePathname() ?? '';
    const resolved = useMemo(() => activeHref ?? resolveActiveNavHref(pathname, navItems), [activeHref, pathname, navItems]);
    return <PanelGroupedNavList items={navItems} activeHref={resolved} />;
}

function CardSidebar({
    navItems,
    user,
    collapsed,
    onToggle,
    activeHref = null,
    fixed = false,
    footerHref = null,
    footerLabel = 'Mi cuenta',
    footerIcon,
    accountHref = null,
    accountLabel = 'Mi cuenta',
    onSearchClick,
    accountSlot,
}: SidebarProps) {
    const pathname = usePathname() ?? '';
    const [hovered, setHovered] = useState(false);

    const resolvedActiveHref = useMemo(() => {
        if (activeHref) return activeHref;
        return resolveActiveNavHref(pathname, navItems);
    }, [activeHref, pathname, navItems]);

    const showExpanded = !collapsed || hovered;
    const userName = user?.name || 'Usuario';
    const userRoleLabel = user?.role || 'Usuario';
    const FooterIcon = footerIcon || IconUser;
    const accountActive = Boolean(accountHref && (pathname === accountHref || pathname.startsWith(`${accountHref}/`)));

    const asideClassName = useMemo(() => {
        if (fixed) {
            return 'hidden md:flex fixed left-0 top-0 bottom-0 z-40 flex-col transition-all duration-300';
        }
        return `panel-sidebar-card hidden lg:block pl-6 pr-2 pt-3 pb-2 shrink-0 transition-[width] duration-200 ${collapsed ? 'w-33' : 'w-77'}`;
    }, [collapsed, fixed]);

    const outerStyle = fixed
        ? {
            width: showExpanded ? '16rem' : '4rem',
            background: 'var(--surface)',
            borderRight: '1px solid var(--border)',
        }
        : undefined;

    const innerClassName = fixed
        ? 'flex items-center h-16 px-4 border-b flex-shrink-0'
        : 'sticky top-24 max-h-[calc(100dvh-7rem)] rounded-card border p-3 flex flex-col';

    const innerStyle = fixed
        ? { borderColor: 'var(--border)' }
        : {
            borderColor: 'var(--border)',
            background: 'color-mix(in srgb, var(--surface) 92%, transparent)',
            boxShadow: 'var(--shadow-md)',
        };

    return (
        <aside
            className={asideClassName}
            style={outerStyle}
            onMouseEnter={() => fixed && collapsed && setHovered(true)}
            onMouseLeave={() => fixed && setHovered(false)}
        >
            <div className={innerClassName} style={innerStyle}>
                <div className={`mb-3 flex ${collapsed ? 'justify-center' : 'justify-end'}`}>
                    {onToggle ? (
                        <button
                            type="button"
                            onClick={onToggle}
                            className="flex h-10 w-10 items-center justify-center rounded-[10px] border transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--fg)] shadow-(--shadow-xs)"
                            style={{ borderColor: 'var(--border)', background: 'var(--surface)', color: 'var(--fg-muted)' }}
                            aria-label={collapsed ? 'Expandir sidebar' : 'Contraer sidebar'}
                        >
                            {collapsed ? <IconChevronRight size={15} /> : <IconChevronLeft size={15} />}
                        </button>
                    ) : null}
                </div>

                {accountSlot ? (
                    !collapsed ? <div className="mb-3">{accountSlot}</div> : null
                ) : accountHref ? (
                    <Link
                        href={accountHref}
                        className={`group mb-3 rounded-xl border transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] ${collapsed ? 'p-1.5 flex justify-center' : 'p-2.5 flex items-center gap-2.5'}`}
                        style={{
                            borderColor: 'var(--border)',
                            background: accountActive ? 'var(--bg-subtle)' : undefined,
                        }}
                        title={collapsed ? `${userName} · ${accountLabel}` : accountLabel}
                        aria-current={accountActive ? 'page' : undefined}
                    >
                        <SidebarAvatar user={user} />
                        {!collapsed ? (
                            <>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm truncate text-(--fg)">
                                        {userName}
                                    </span>
                                    <span className="block text-xs truncate text-(--fg-muted)">
                                        {accountLabel} · {userRoleLabel}
                                    </span>
                                </span>
                                <IconSettings size={15} stroke={1.8} className="shrink-0 text-(--fg-muted)" aria-hidden />
                            </>
                        ) : null}
                    </Link>
                ) : (
                    <div
                        className={`mb-3 rounded-xl border ${collapsed ? 'p-1.5 flex justify-center' : 'p-2.5 flex items-center gap-2.5'}`}
                        style={{ borderColor: 'var(--border)' }}
                        title={collapsed ? `${userName} · ${userRoleLabel}` : undefined}
                    >
                        <SidebarAvatar user={user} />
                        {!collapsed ? (
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm truncate text-(--fg)">
                                    {userName}
                                </span>
                                <span className="block text-xs truncate text-(--fg-muted)">
                                    {userRoleLabel}
                                </span>
                            </span>
                        ) : null}
                    </div>
                )}

                {onSearchClick ? (
                    <button
                        type="button"
                        onClick={onSearchClick}
                        className={`mb-3 flex h-9 w-full items-center rounded-[10px] border text-sm transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] ${collapsed ? 'justify-center' : 'gap-2 px-2.5'}`}
                        style={{ borderColor: 'var(--border)', color: 'var(--fg-muted)' }}
                        aria-label="Buscar en el panel"
                        title="Buscar (Ctrl+K)"
                    >
                        <IconSearch size={15} stroke={1.9} aria-hidden />
                        {!collapsed ? (
                            <>
                                <span className="flex-1 text-left">Buscar</span>
                                <kbd className="rounded border px-1 text-2xs font-medium" style={{ borderColor: 'var(--border)' }}>Ctrl K</kbd>
                            </>
                        ) : null}
                    </button>
                ) : null}

                {/* Si el menú es más alto que la pantalla, se desplaza solo la lista. */}
                <div className="no-scrollbar -mx-1 min-h-0 flex-1 overflow-y-auto px-1">
                    <PanelGroupedNavList
                        items={navItems}
                        activeHref={resolvedActiveHref}
                        collapsed={collapsed}
                    />
                </div>

                {footerHref ? (
                    <div className="pt-3 mt-3 border-t border-(--border)">
                        <Link
                            href={footerHref}
                            className={`group flex h-10 items-center rounded-[10px] border transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--fg)] ${
                                collapsed ? 'justify-center' : 'gap-2 px-2.5'
                            }`}
                            style={{ borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
                            title={collapsed ? footerLabel : undefined}
                        >
                            <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-[var(--bg-muted)]">
                                <FooterIcon size={13} stroke={1.9} />
                            </span>
                            {!collapsed ? <span className="text-sm">{footerLabel}</span> : null}
                        </Link>
                    </div>
                ) : null}
            </div>
        </aside>
    );
}

export type AppSidebarProps = SidebarProps;
export { Sidebar as AppSidebar };

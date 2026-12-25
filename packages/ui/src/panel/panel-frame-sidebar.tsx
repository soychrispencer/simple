'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconArrowUpRight, IconLogout, IconMoon, IconSearch, IconSun } from '@tabler/icons-react';
import type { SimpleAppId } from '@simple/config';
import { AppSwitcher } from '../brand/app-switcher';
import { BrandLogo } from '../brand/brand-logo';
import type { NavItem } from '../sidebar/app-sidebar';
import { ThemeToggleButton } from '../theme-toggle-button';
import { cleanPanelPath } from './resolve-active-nav';

type PanelFrameSidebarProps = {
    appId: SimpleAppId;
    navItems: NavItem[];
    activeHref: string | null;
    avatar: ReactNode;
    userName: string;
    roleLabel: string;
    accountHref?: string | null;
    onSearch?: () => void;
    /** Botón de avisos, junto al nombre de la app. */
    notificationSlot?: ReactNode;
    siteHref?: string | null;
    siteLabel?: string;
    onLogout?: () => void;
    /** Si se entrega, el logo abre esta dirección en vez del cambio de app. */
    brandHref?: string;
    /** Reemplaza la tarjeta de la cuenta (p. ej. ingreso para visitas). */
    accountSlot?: ReactNode;
    /** Controles propios de la app, junto a los botones de abajo. */
    tools?: ReactNode;
    /** Con qué perfil o espacio se trabaja, sobre la cuenta. */
    context?: ReactNode;
};

/** Menú de computador: va sobre el marco negro que rodea el contenido. */
export function PanelFrameSidebar({
    appId, navItems, activeHref, avatar, userName, roleLabel, accountHref, onSearch, notificationSlot, siteHref, siteLabel = 'Ver el sitio', onLogout, brandHref, accountSlot, tools, context,
}: PanelFrameSidebarProps) {
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const navRef = useRef<HTMLElement>(null);

    // En pantallas bajas el menú se desplaza: la sección abierta siempre queda a la vista.
    useEffect(() => {
        navRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
    }, [activeHref]);

    const account = (
        <>
            {avatar}
            <span className="min-w-0">
                <span className="block truncate font-medium">{userName}</span>
                <span className="simple-side__muted block truncate text-sm">{roleLabel}</span>
            </span>
        </>
    );

    return (
        <aside className="simple-side" aria-label="Menú del panel">
            <div className="flex items-center justify-between gap-2">
                {brandHref ? (
                    <Link href={brandHref}><BrandLogo appId={appId} size="lg" wordmark="app" className="header-app-logo" /></Link>
                ) : (
                    <button type="button" onClick={() => setSwitcherOpen(true)} aria-label="Cambiar de app" aria-haspopup="dialog">
                        <BrandLogo appId={appId} size="lg" wordmark="app" className="header-app-logo" />
                    </button>
                )}
                {notificationSlot}
            </div>
            {switcherOpen ? <AppSwitcher currentAppId={appId} onClose={() => setSwitcherOpen(false)} /> : null}

            <nav ref={navRef} className="simple-side__nav" aria-label="Secciones">
                {onSearch ? (
                    <button type="button" onClick={onSearch} className="simple-side__item">
                        <IconSearch size={20} stroke={1.8} aria-hidden />
                        <span className="flex-1 text-left">Buscar</span>
                        <kbd className="simple-side__muted font-sans text-xs">Ctrl K</kbd>
                    </button>
                ) : null}
                {navItems.map((item, index) => {
                    const Icon = item.icon;
                    const active = activeHref != null && cleanPanelPath(activeHref) === cleanPanelPath(item.href);
                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            scroll={false}
                            className="simple-side__item"
                            data-group={index > 0 && navItems[index - 1]?.section !== item.section ? '' : undefined}
                            aria-current={active ? 'page' : undefined}
                        >
                            <Icon size={20} stroke={1.8} />
                            <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            {item.attention ? <span className="simple-side__dot"><span className="sr-only">Falta completar</span></span> : null}
                            {item.badge ? <span className="simple-side__muted text-xs">{item.badge}</span> : null}
                        </Link>
                    );
                })}
            </nav>

            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
                {context}
                {accountSlot ?? (accountHref
                    ? <Link href={accountHref} className="simple-side__account">{account}</Link>
                    : <div className="simple-side__account">{account}</div>)}
                <div className="flex gap-2">
                    <ThemeToggleButton variant="plain" className="simple-round" SunIcon={IconSun} MoonIcon={IconMoon} iconSize={18} />
                    {siteHref ? (
                        <Link href={siteHref} className="simple-round" aria-label={siteLabel} title={siteLabel}>
                            <IconArrowUpRight size={18} aria-hidden />
                        </Link>
                    ) : null}
                    {onLogout ? (
                        <button type="button" onClick={onLogout} className="simple-round" aria-label="Cerrar sesión" title="Cerrar sesión">
                            <IconLogout size={18} aria-hidden />
                        </button>
                    ) : null}
                    {tools}
                </div>
            </div>
        </aside>
    );
}

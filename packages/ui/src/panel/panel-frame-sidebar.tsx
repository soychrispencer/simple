'use client';

import { useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { IconChevronDown, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconMoon, IconSearch, IconSelector, IconSun } from '@tabler/icons-react';
import type { SimpleAppId } from '@simple/config';
import { AppSwitcher } from '../brand/app-switcher';
import { BrandLogo } from '../brand/brand-logo';
import { ThemeToggleButton } from '../theme-toggle-button';
import { PanelAccountActions } from './panel-account-actions';
import { PanelNavItems, type NavItem } from './panel-nav-items';
import { usePanelNavMotion } from './use-panel-nav-motion';

type PanelFrameSidebarProps = {
    appId: SimpleAppId;
    navItems: NavItem[];
    activeHref: string | null;
    avatar: ReactNode;
    userName: string;
    roleLabel: string;
    /** Solo íconos. */
    collapsed: boolean;
    onToggleCollapsed: () => void;
    accountHref?: string | null;
    accountLabel?: string;
    onSearch?: () => void;
    /** Botón de avisos, junto al nombre de la app. */
    notificationSlot?: ReactNode;
    siteHref?: string | null;
    siteLabel?: string;
    onLogout?: () => void;
    /** Reemplaza la tarjeta de la cuenta (p. ej. ingreso para visitas). */
    accountSlot?: ReactNode;
    /** Controles propios de la app, dentro del menú de la cuenta. */
    tools?: ReactNode;
    /** Con qué perfil o espacio se trabaja, sobre la cuenta. */
    context?: ReactNode;
};

/** Menú de computador: una tarjeta más, flotando a la izquierda como la barra de abajo en el celular. */
export function PanelFrameSidebar({
    appId, navItems, activeHref, avatar, userName, roleLabel, collapsed, onToggleCollapsed, accountHref, accountLabel, onSearch, notificationSlot, siteHref, siteLabel, onLogout, accountSlot, tools, context,
}: PanelFrameSidebarProps) {
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
    const accountRef = useRef<HTMLDivElement>(null);
    const mainItems = navItems.filter((item) => !item.sectionHidden);
    const pinnedItems = navItems.filter((item) => item.sectionHidden);
    const navRef = usePanelNavMotion(activeHref, mainItems.map((item) => item.href).join('|'));

    useEffect(() => {
        if (!accountOpen) return;
        const onPointerDown = (event: globalThis.PointerEvent) => {
            if (!accountRef.current?.contains(event.target as Node)) setAccountOpen(false);
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setAccountOpen(false);
            accountRef.current?.querySelector('button')?.focus();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [accountOpen]);

    // Con el menú achicado, el nombre de cada sección aparece al lado del ícono.
    const showTip = (event: PointerEvent | FocusEvent) => {
        const target = collapsed ? (event.target as HTMLElement).closest<HTMLElement>('[data-tip]') : null;
        const box = target?.getBoundingClientRect();
        setTip(target?.dataset.tip && box ? { label: target.dataset.tip, top: box.top + box.height / 2 } : null);
    };

    const guest = Boolean(accountSlot);
    const toggleLabel = collapsed ? 'Agrandar menú' : 'Achicar menú';
    const ToggleIcon = collapsed ? IconLayoutSidebarLeftExpand : IconLayoutSidebarLeftCollapse;

    return (
        <aside
            className="simple-side"
            aria-label="Menú del panel"
            onPointerOver={showTip}
            onPointerLeave={() => setTip(null)}
            onFocus={showTip}
            onBlur={() => setTip(null)}
        >
            <div className="simple-side__head">
                <button type="button" onClick={() => setSwitcherOpen(true)} className="simple-side__brand" aria-label="Cambiar de app" aria-haspopup="dialog" data-tip="Cambiar de app">
                    <BrandLogo appId={appId} size="lg" wordmark="app" className="header-app-logo" />
                    <IconChevronDown size={16} className="simple-side__muted simple-side__label shrink-0" aria-hidden />
                </button>
                {notificationSlot}
            </div>
            {switcherOpen ? <AppSwitcher currentAppId={appId} onClose={() => setSwitcherOpen(false)} /> : null}

            <nav ref={navRef} className="simple-side__nav" aria-label="Secciones">
                <i className="simple-side__pill" aria-hidden />
                {onSearch ? (
                    <button type="button" onClick={onSearch} className="simple-side__item" aria-label="Buscar" data-tip="Buscar, Ctrl K">
                        <IconSearch size={20} stroke={1.8} aria-hidden />
                        <span className="simple-side__label flex-1 text-left">Buscar</span>
                        <kbd className="simple-side__muted simple-side__label font-sans text-xs">Ctrl K</kbd>
                    </button>
                ) : null}
                <PanelNavItems items={mainItems} activeHref={activeHref} />
            </nav>

            <div className="simple-side__foot">
                <div className="simple-side__pinned">
                    {pinnedItems.length > 0 ? (
                        <nav aria-label="Ajustes">
                            <PanelNavItems items={pinnedItems} activeHref={activeHref} />
                        </nav>
                    ) : null}
                    <button
                        type="button"
                        onClick={() => { setTip(null); setAccountOpen(false); onToggleCollapsed(); }}
                        className="simple-side__item"
                        aria-label={toggleLabel}
                        aria-expanded={!collapsed}
                        data-tip={toggleLabel}
                    >
                        <ToggleIcon size={20} stroke={1.8} aria-hidden />
                        <span className="simple-side__label">{toggleLabel}</span>
                    </button>
                </div>
                {!collapsed ? context : null}
                {guest && !collapsed ? (
                    <>
                        {accountSlot}
                        <div className="flex gap-2">
                            <ThemeToggleButton variant="plain" className="simple-round" SunIcon={IconSun} MoonIcon={IconMoon} iconSize={18} />
                            {tools}
                        </div>
                    </>
                ) : (
                    <div ref={accountRef} className="relative">
                        {accountOpen ? (
                            <div className="simple-side__menu" id="panel-account-menu">
                                {collapsed && context ? <div className="p-2">{context}</div> : null}
                                {guest ? <div className="p-2">{accountSlot}</div> : null}
                                <PanelAccountActions
                                    accountHref={guest ? null : accountHref}
                                    accountLabel={accountLabel}
                                    siteHref={siteHref}
                                    siteLabel={siteLabel}
                                    onLogout={guest ? undefined : onLogout}
                                    onNavigate={() => setAccountOpen(false)}
                                />
                                {tools ? <div className="flex p-2">{tools}</div> : null}
                            </div>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => { setTip(null); setAccountOpen((open) => !open); }}
                            className="simple-side__account"
                            aria-label={`Tu cuenta, ${userName}`}
                            aria-expanded={accountOpen}
                            aria-controls="panel-account-menu"
                            data-tip={accountOpen ? undefined : userName}
                        >
                            {avatar}
                            <span className="simple-side__label min-w-0 flex-1 text-left">
                                <span className="block truncate font-medium">{userName}</span>
                                <span className="simple-side__muted block truncate text-sm">{roleLabel}</span>
                            </span>
                            <IconSelector size={18} className="simple-side__muted simple-side__label shrink-0" aria-hidden />
                        </button>
                    </div>
                )}
            </div>

            {collapsed && tip ? (
                <span className="simple-side__tip" ref={(node) => { node?.style.setProperty('--tip-y', `${tip.top}px`); }} aria-hidden>{tip.label}</span>
            ) : null}
        </aside>
    );
}

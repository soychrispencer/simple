'use client';

import { useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { IconChevronDown, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconSearch } from '@tabler/icons-react';
import type { SimpleAppId } from '@simple/config';
import { AppSwitcher } from '../brand/app-switcher';
import { BrandLogo } from '../brand/brand-logo';
import { PanelNavItems, type NavItem } from './panel-nav-items';
import { usePanelNavMotion } from './use-panel-nav-motion';

type PanelFrameSidebarProps = {
    appId: SimpleAppId;
    navItems: NavItem[];
    activeHref: string | null;
    /** Solo íconos. */
    collapsed: boolean;
    onToggleCollapsed: () => void;
    onSearch?: () => void;
    /** Invitación a entrar, para visitas sin cuenta. */
    guestSlot?: ReactNode;
};

/** Menú de computador, solo para moverse entre secciones. La cuenta y los avisos van arriba a la derecha (`PanelFrameTools`). */
export function PanelFrameSidebar({
    appId, navItems, activeHref, collapsed, onToggleCollapsed, onSearch, guestSlot,
}: PanelFrameSidebarProps) {
    const [switcherOpen, setSwitcherOpen] = useState(false);
    const [tip, setTip] = useState<{ label: string; top: number } | null>(null);
    const mainItems = navItems.filter((item) => !item.sectionHidden);
    const pinnedItems = navItems.filter((item) => item.sectionHidden);
    const navRef = usePanelNavMotion(activeHref, mainItems.map((item) => item.href).join('|'));

    // Con el menú achicado, el nombre de cada sección aparece al lado del ícono.
    const showTip = (event: PointerEvent | FocusEvent) => {
        const target = collapsed ? (event.target as HTMLElement).closest<HTMLElement>('[data-tip]') : null;
        const box = target?.getBoundingClientRect();
        setTip(target?.dataset.tip && box ? { label: target.dataset.tip, top: box.top + box.height / 2 } : null);
    };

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
                <button
                    type="button"
                    onClick={() => { setTip(null); onToggleCollapsed(); }}
                    className="simple-side__toggle"
                    aria-label={toggleLabel}
                    aria-expanded={!collapsed}
                    title={collapsed ? undefined : toggleLabel}
                    data-tip={toggleLabel}
                >
                    <ToggleIcon size={20} stroke={1.8} aria-hidden />
                </button>
            </div>
            {switcherOpen ? <AppSwitcher currentAppId={appId} onClose={() => setSwitcherOpen(false)} /> : null}

            {onSearch ? (
                <button type="button" onClick={onSearch} className="simple-side__item simple-side__search" aria-label="Buscar" data-tip="Buscar, Ctrl K">
                    <IconSearch size={20} stroke={1.8} aria-hidden />
                    <span className="simple-side__label flex-1 text-left">Buscar</span>
                    <kbd className="simple-side__muted simple-side__label font-sans text-xs">Ctrl K</kbd>
                </button>
            ) : null}

            <nav ref={navRef} className="simple-side__nav" aria-label="Secciones">
                <i className="simple-side__pill" aria-hidden />
                <PanelNavItems items={mainItems} activeHref={activeHref} />
            </nav>

            {pinnedItems.length > 0 || (guestSlot && !collapsed) ? <div className="simple-side__foot">
                {pinnedItems.length > 0 ? (
                    <nav className="simple-side__pinned" aria-label="Ajustes">
                        <PanelNavItems items={pinnedItems} activeHref={activeHref} />
                    </nav>
                ) : null}
                {collapsed ? null : guestSlot}
            </div> : null}

            {collapsed && tip ? (
                <span className="simple-side__tip" ref={(node) => { node?.style.setProperty('--tip-y', `${tip.top}px`); }} aria-hidden>{tip.label}</span>
            ) : null}
        </aside>
    );
}

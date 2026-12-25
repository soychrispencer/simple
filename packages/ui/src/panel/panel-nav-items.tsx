'use client';

import Link from 'next/link';
import type { ComponentType } from 'react';
import { cleanPanelPath } from './resolve-active-nav';

export type NavItem = {
    href: string;
    label: string;
    icon: ComponentType<{ size?: number; stroke?: number }>;
    /** Un número (pendientes) va en un globo del color de la app; un texto («Nuevo») queda discreto. */
    badge?: string;
    /** Los grupos se separan con aire. */
    section?: string;
    /** Va fijo abajo, siempre a la vista (p. ej. Configuración). */
    sectionHidden?: boolean;
    /** Punto de aviso: falta completar algo en esta sección. */
    attention?: boolean;
};

export type UserInfo = {
    name: string;
    role: string;
    avatar?: string;
};

type PanelNavItemsProps = {
    items: NavItem[];
    activeHref: string | null;
    onNavigate?: () => void;
};

function NavBadge({ item }: { item: NavItem }) {
    if (item.badge && /^\d/.test(item.badge)) {
        return <span className="simple-side__count">{item.badge}<span className="sr-only"> por revisar</span></span>;
    }
    return (
        <>
            {item.attention ? <span className="simple-side__dot"><span className="sr-only">Falta completar</span></span> : null}
            {item.badge ? <span className="simple-side__muted simple-side__label text-xs">{item.badge}</span> : null}
        </>
    );
}

/** Secciones del panel: la misma lista en el menú de computador y en el del celular. */
export function PanelNavItems({ items, activeHref, onNavigate }: PanelNavItemsProps) {
    return items.map((item, index) => {
        const Icon = item.icon;
        const active = activeHref != null && cleanPanelPath(activeHref) === cleanPanelPath(item.href);
        return (
            <Link
                key={item.href}
                href={item.href}
                scroll={false}
                onClick={onNavigate}
                className="simple-side__item"
                data-tip={item.label}
                data-group={index > 0 && items[index - 1]?.section !== item.section ? '' : undefined}
                aria-current={active ? 'page' : undefined}
            >
                <Icon size={20} stroke={1.8} />
                <span className="simple-side__label min-w-0 flex-1 truncate">{item.label}</span>
                <NavBadge item={item} />
            </Link>
        );
    });
}

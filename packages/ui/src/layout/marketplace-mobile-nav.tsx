'use client';

import type { ComponentType, ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { IconHeart, IconHome, IconMessageCircle, IconPlus, IconSearch } from '@tabler/icons-react';
import { SimpleBar, type SimpleBarItem } from './simple-bar';
import { shouldHideMarketplaceMobileNav } from './bottom-nav-utils';

export type MarketplaceMobileNavProps = {
    LinkComponent: ComponentType<{ href: string; className?: string; children: ReactNode }>;
    /** Listados que cuentan como «Buscar». */
    searchPaths: string[];
    /** Fichas con su propia acción abajo: ahí la barra no aparece. */
    hiddenPrefixes?: string[];
};

const ITEMS: SimpleBarItem[] = [
    { href: '/', icon: IconHome, label: 'Inicio' },
    { href: '/ventas', icon: IconSearch, label: 'Buscar' },
    { href: '/panel/publicar', icon: IconPlus, label: 'Publicar' },
    { href: '/panel/mi-cuenta/guardados', icon: IconHeart, label: 'Guardado' },
    { href: '/panel/mensajes', icon: IconMessageCircle, label: 'Chat' },
];

/** Barra de abajo de Autos y Propiedades fuera del panel. */
export function MarketplaceMobileNav({ LinkComponent, searchPaths, hiddenPrefixes = [] }: MarketplaceMobileNavProps) {
    const pathname = usePathname() ?? '';
    if (shouldHideMarketplaceMobileNav(pathname) || hiddenPrefixes.some((prefix) => pathname.startsWith(prefix))) return null;

    const items = ITEMS.map((item) => ({
        ...item,
        active: item.href === '/ventas' ? searchPaths.includes(pathname) : pathname === item.href,
    }));

    return (
        <div className="lg:hidden">
            <SimpleBar items={items} LinkComponent={LinkComponent} />
        </div>
    );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconHeart, IconHome, IconMessageCircle, IconMusic, IconSearch } from '@tabler/icons-react';
import { SimpleBar } from '@simple/ui/layout';

const ITEMS = [
    { href: '/', label: 'Inicio', icon: IconHome },
    { href: '/mariachis', label: 'Buscar', icon: IconSearch },
    { href: '/panel/serenatas', label: 'Serenatas', icon: IconMusic },
    { href: '/panel/guardados', label: 'Guardado', icon: IconHeart },
    { href: '/panel/mensajes', label: 'Chat', icon: IconMessageCircle },
];

/** Barra de abajo fuera del panel. */
export function MobileNav() {
    const pathname = usePathname() ?? '';
    return <SimpleBar items={ITEMS.map((item) => ({ ...item, active: item.href === pathname }))} LinkComponent={Link} />;
}

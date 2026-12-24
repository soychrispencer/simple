'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconHeart, IconHome, IconReceipt2, IconSearch, IconShoppingBag } from '@tabler/icons-react';
import { SimpleBar } from '@simple/ui/layout';
import { useCart } from '@/context/cart-context';

const ITEMS = [
    { href: '/', label: 'Inicio', icon: IconHome },
    { href: '/explorar', label: 'Buscar', icon: IconSearch },
    { href: '/carrito', label: 'Carro', icon: IconShoppingBag },
    { href: '/panel/guardados', label: 'Guardado', icon: IconHeart },
    { href: '/panel/compras', label: 'Compras', icon: IconReceipt2 },
];

/** Barra de abajo fuera del panel. */
export function MobileNav() {
    const pathname = usePathname() ?? '';
    const { totalCount } = useCart();
    return (
        <SimpleBar
            items={ITEMS.map((item) => ({ ...item, active: item.href === pathname, count: item.href === '/carrito' ? totalCount : 0 }))}
            LinkComponent={Link}
        />
    );
}

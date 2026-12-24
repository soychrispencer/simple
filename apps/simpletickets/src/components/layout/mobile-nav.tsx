'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { IconCalendarEvent, IconHeart, IconSpeakerphone, IconTicket } from '@tabler/icons-react';
import { SimpleBar } from '@simple/ui/layout';

const ITEMS = [
    { href: '/', label: 'Eventos', icon: IconCalendarEvent },
    { href: '/mis-entradas', label: 'Entradas', icon: IconTicket },
    { href: '/guardados', label: 'Guardado', icon: IconHeart },
    { href: '/organizadores', label: 'Organizar', icon: IconSpeakerphone },
];

/** Barra de abajo fuera del panel. */
export function MobileNav() {
    const pathname = usePathname() ?? '';
    return <SimpleBar items={ITEMS.map((item) => ({ ...item, active: item.href === pathname }))} LinkComponent={Link} />;
}

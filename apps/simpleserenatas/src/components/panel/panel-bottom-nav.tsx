'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { SimpleBar } from '@simple/ui/layout';
import { openPanelMobileMenu } from '@simple/ui/panel';
import { getMobileBottomNavItems, isPanelNavActive } from '@/components/panel/panel-nav-config';
import { useSerenata } from '@/context/serenata-context';
import { sectionFromPanelPath } from '@/lib/panel-routes';

export function PanelBottomNav() {
    const pathname = usePathname() ?? '';
    const { mode, activeRole, profiles } = useSerenata();
    const section = sectionFromPanelPath(pathname);
    const items = getMobileBottomNavItems(mode, profiles, activeRole).map(({ href, label, icon }) => ({
        href,
        label,
        icon,
        active: isPanelNavActive(pathname, href, section),
    }));

    return (
        <SimpleBar
            items={items}
            LinkComponent={Link}
            ariaLabel="Navegación del panel"
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={!items.some((item) => item.active)}
        />
    );
}

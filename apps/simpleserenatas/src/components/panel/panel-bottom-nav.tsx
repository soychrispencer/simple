'use client';

import { usePathname } from 'next/navigation';
import { PanelBottomNav as SharedBottomNav } from '@simple/ui/panel';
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

    return <SharedBottomNav items={items} />;
}

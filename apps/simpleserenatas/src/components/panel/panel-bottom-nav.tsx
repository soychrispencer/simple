'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { PanelBottomNav as SharedPanelBottomNav, openPanelMobileMenu } from '@simple/ui/panel';
import { applyBottomNavPrimaryHighlight } from '@simple/ui/layout';
import {
    getMobileBottomNavItems,
    getPrimaryActionConfig,
    isPanelNavActive,
} from '@/components/panel/panel-nav-config';
import { useSerenata } from '@/context/serenata-context';
import { sectionFromPanelPath } from '@/lib/panel-routes';

export function PanelBottomNav() {
    const pathname = usePathname() ?? '';
    const { mode, activeRole, profiles } = useSerenata();
    const section = sectionFromPanelPath(pathname);
    const primaryAction = getPrimaryActionConfig(mode, profiles, pathname, activeRole);
    const tabs = getMobileBottomNavItems(mode, profiles, activeRole);

    const navItems = applyBottomNavPrimaryHighlight(
        tabs.map((item) => ({
            href: item.href,
            label: item.label,
            icon: item.icon,
            active: isPanelNavActive(pathname, item.href, section),
        })),
        primaryAction.show ? primaryAction.href : null,
    );

    const moreActive = !navItems.some((item) => item.active);

    return (
        <SharedPanelBottomNav
            items={navItems}
            LinkComponent={Link}
            onMoreClick={() => openPanelMobileMenu()}
            moreActive={moreActive}
        />
    );
}

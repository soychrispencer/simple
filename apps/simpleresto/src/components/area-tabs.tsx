'use client';

import { useRouter } from 'next/navigation';
import { SimpleTabs } from '@simple/ui/layout';
import type { NavArea } from '@/lib/navigation';

/** Secciones del área abierta. Con una sola no hay nada que elegir. */
export function AreaTabs({ area, activeHref, badges }: { area: NavArea; activeHref: string; badges: Record<string, number> }) {
    const router = useRouter();
    if (area.tabs.length < 2) return null;
    return (
        <SimpleTabs
            label={area.label}
            items={area.tabs.map((tab) => ({ id: tab.href, label: tab.label, count: badges[tab.href] || null }))}
            value={activeHref}
            onChange={(href) => router.push(href, { scroll: false })}
        />
    );
}

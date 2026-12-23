'use client';

import Link from 'next/link';
import type { NavArea } from '@/lib/navigation';

/** Secciones del área abierta. Con una sola no hay nada que elegir. */
export function AreaTabs({ area, activeHref, badges }: { area: NavArea; activeHref: string; badges: Record<string, number> }) {
    if (area.tabs.length < 2) return null;
    return (
        <nav className="rn-tabs" aria-label={area.label}>
            {area.tabs.map((tab) => (
                <Link key={tab.href} href={tab.href} scroll={false} aria-current={tab.href === activeHref ? 'page' : undefined}>
                    {tab.label}
                    {badges[tab.href] ? <span className="rn-count" aria-label={`${badges[tab.href]} por atender`}>{badges[tab.href]}</span> : null}
                </Link>
            ))}
        </nav>
    );
}

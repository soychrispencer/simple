'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { API_BASE } from '@simple/config';

export type PanelUsageVertical = 'agenda' | 'autos' | 'propiedades' | 'serenatas' | 'tickets' | 'tiendas';

/**
 * Deja la ruta sin datos de nadie: los ids (uuid, números, tokens) pasan a
 * «:id», así /panel/clientes/8f3e… cuenta como /panel/clientes/:id.
 */
export function normalizePanelUsagePath(pathname: string): string | null {
    const clean = pathname.split(/[?#]/)[0]!.toLowerCase().replace(/\/+$/, '');
    if (clean !== '/panel' && !clean.startsWith('/panel/')) return null;
    const segments = clean.split('/').filter(Boolean).slice(0, 6).map((segment) => (
        /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(segment) || /\d/.test(segment) || segment.length > 40 || !/^[a-z0-9-]+$/.test(segment)
            ? ':id'
            : segment
    ));
    return `/${segments.join('/')}`;
}

/**
 * Medición de uso del panel: avisa a la API cada vez que se entra a una
 * sección. Solo la ruta, nunca lo que hay en ella. No muestra nada.
 */
export function PanelUsageTracker({ vertical }: { vertical: PanelUsageVertical }) {
    const pathname = usePathname();
    const lastRef = useRef<string | null>(null);

    useEffect(() => {
        const section = pathname ? normalizePanelUsagePath(pathname) : null;
        if (!section || section === lastRef.current) return;
        // Se marca al enviar (no antes), para que un efecto que se repite no pierda la visita.
        const timer = window.setTimeout(() => {
            lastRef.current = section;
            void fetch(`${API_BASE}/api/platform/usage`, {
                method: 'POST',
                credentials: 'include',
                keepalive: true,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ vertical, section }),
            }).catch(() => undefined);
        }, 800);
        return () => window.clearTimeout(timer);
    }, [pathname, vertical]);

    return null;
}

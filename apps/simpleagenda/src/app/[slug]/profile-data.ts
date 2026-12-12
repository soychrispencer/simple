import { cache } from 'react';
import type { AgendaPublicProfile } from './agenda-public-site';
import { DEMO_PROFILES } from './demo-profiles';

export const API_BASE = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app').replace(/\/$/, '');

export type ProfileResult =
    | { status: 'found'; profile: AgendaPublicProfile }
    | { status: 'not_published'; displayName: string }
    | { status: 'not_found' }
    | { status: 'unavailable' };

async function fetchProfessionalProfile(slug: string): Promise<ProfileResult> {
    if (slug.includes('.')) return { status: 'not_found' };

    // Si es un perfil demo modelo, proveemos datos garantizados y realistas
    if (DEMO_PROFILES[slug]) {
        return { status: 'found', profile: DEMO_PROFILES[slug] };
    }

    try {
        const res = await fetch(`${API_BASE}/api/public/agenda/${slug}`, { cache: 'no-store' });
        if (res.status === 403) {
            const body = await res.json().catch(() => ({})) as { reason?: string; displayName?: string };
            if (body.reason === 'not_published') {
                return { status: 'not_published', displayName: body.displayName ?? '' };
            }
        }
        if (res.status >= 500 || res.status === 429) return { status: 'unavailable' };
        if (!res.ok) return { status: 'not_found' };
        const data = await res.json() as { ok: boolean; profile: AgendaPublicProfile };
        return data.ok ? { status: 'found', profile: data.profile } : { status: 'not_found' };
    } catch {
        return { status: 'unavailable' };
    }
}

/** Una sola consulta por request aunque la pidan la página, los metadatos y la imagen para compartir. */
export const getProfessionalProfile = cache(fetchProfessionalProfile);

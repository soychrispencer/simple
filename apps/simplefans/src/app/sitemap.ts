import type { MetadataRoute } from 'next';
import { FANS_SITE_URL } from '@/lib/site-url';

const API_BASE = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

export const revalidate = 3600;

/** Perfiles aptos para todo público: son los que conviene que aparezcan en buscadores. */
async function loadPublicCreatorHandles(): Promise<string[]> {
    try {
        const res = await fetch(`${API_BASE}/api/fans/explore?lane=sfw`, { next: { revalidate: 3600 } });
        if (!res.ok) return [];
        const data = (await res.json()) as { creators?: Array<{ handle?: string }> };
        return (data.creators ?? []).map((c) => c.handle).filter((h): h is string => Boolean(h)).slice(0, 500);
    } catch {
        return [];
    }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date();
    const handles = await loadPublicCreatorHandles();
    return [
        { url: FANS_SITE_URL, lastModified: now, changeFrequency: 'daily', priority: 1 },
        { url: `${FANS_SITE_URL}/explorar`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
        ...handles.map((handle) => ({
            url: `${FANS_SITE_URL}/creador/${encodeURIComponent(handle)}`,
            lastModified: now,
            changeFrequency: 'weekly' as const,
            priority: 0.7,
        })),
        ...['terminos', 'privacidad', 'contenido', 'denuncias'].map((slug) => ({
            url: `${FANS_SITE_URL}/${slug}`,
            lastModified: now,
            changeFrequency: 'monthly' as const,
            priority: 0.2,
        })),
    ];
}

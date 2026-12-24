import type { MetadataRoute } from 'next';
import { loadPublicEvents, SITE_URL } from '@/lib/public-server';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const events = await loadPublicEvents();
    const organizers = [...new Set(events.map((e) => e.organizer?.slug).filter((slug): slug is string => Boolean(slug)))];
    return [
        { url: SITE_URL, changeFrequency: 'daily', priority: 1 },
        ...events.map((e) => ({ url: `${SITE_URL}/evento/${e.slug}`, changeFrequency: 'daily' as const, priority: 0.8 })),
        ...organizers.map((slug) => ({ url: `${SITE_URL}/organizador/${slug}`, changeFrequency: 'weekly' as const, priority: 0.5 })),
    ];
}

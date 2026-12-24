import type { MetadataRoute } from 'next';
import { getSimpleAppBrand } from '@simple/config';
import { publicFetch } from '@simple/utils';

const SITE_URL = getSimpleAppBrand('simpleserenatas').siteUrl;

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const data = await publicFetch<{ items?: Array<{ slug: string }> }>('/api/serenatas/marketplace/groups');
    return [
        { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
        { url: `${SITE_URL}/mariachis`, changeFrequency: 'daily', priority: 0.9 },
        ...(data?.items ?? []).map((group) => ({
            url: `${SITE_URL}/${encodeURIComponent(group.slug)}`,
            changeFrequency: 'weekly' as const,
            priority: 0.8,
        })),
    ];
}

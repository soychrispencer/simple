import type { MetadataRoute } from 'next';
import { TIENDAS_INTERNAL_API_BASE, TIENDAS_SITE_URL } from '@/lib/site-url';

export const revalidate = 3600;

async function fetchPublicSlugs(): Promise<{ productSlugs: string[]; storeSlugs: string[] }> {
    try {
        const [prodRes, storesRes] = await Promise.all([
            fetch(`${TIENDAS_INTERNAL_API_BASE}/api/public/tiendas/products?pageSize=48`, {
                next: { revalidate: 3600 },
            }),
            fetch(`${TIENDAS_INTERNAL_API_BASE}/api/public/tiendas/stores`, {
                next: { revalidate: 3600 },
            }),
        ]);

        const prodJson = prodRes.ok
            ? ((await prodRes.json()) as { items?: Array<{ slug?: string }> })
            : { items: [] };
        const storesJson = storesRes.ok
            ? ((await storesRes.json()) as { stores?: Array<{ slug?: string }> })
            : { stores: [] };

        return {
            productSlugs: (prodJson.items ?? [])
                .map((p) => p.slug)
                .filter((s): s is string => Boolean(s)),
            storeSlugs: (storesJson.stores ?? [])
                .map((s) => s.slug)
                .filter((s): s is string => Boolean(s)),
        };
    } catch {
        return { productSlugs: [], storeSlugs: [] };
    }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const now = new Date();
    const { productSlugs, storeSlugs } = await fetchPublicSlugs();

    return [
        { url: TIENDAS_SITE_URL, lastModified: now, changeFrequency: 'daily', priority: 1 },
        { url: `${TIENDAS_SITE_URL}/explorar`, lastModified: now, changeFrequency: 'hourly', priority: 0.9 },
        { url: `${TIENDAS_SITE_URL}/tiendas`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
        { url: `${TIENDAS_SITE_URL}/vender`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
        ...storeSlugs.map((slug) => ({
            url: `${TIENDAS_SITE_URL}/tienda/${encodeURIComponent(slug)}`,
            lastModified: now,
            changeFrequency: 'daily' as const,
            priority: 0.8,
        })),
        ...productSlugs.map((slug) => ({
            url: `${TIENDAS_SITE_URL}/producto/${encodeURIComponent(slug)}`,
            lastModified: now,
            changeFrequency: 'daily' as const,
            priority: 0.75,
        })),
        ...['terminos', 'privacidad'].map((slug) => ({
            url: `${TIENDAS_SITE_URL}/${slug}`,
            lastModified: now,
            changeFrequency: 'monthly' as const,
            priority: 0.2,
        })),
    ];
}

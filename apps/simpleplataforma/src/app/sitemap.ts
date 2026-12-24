import type { MetadataRoute } from 'next';
import { getSimpleAppBrand } from '@simple/config';

const SITE_URL = getSimpleAppBrand('simpleplataforma').siteUrl;

export default function sitemap(): MetadataRoute.Sitemap {
    return [
        { url: SITE_URL, changeFrequency: 'weekly', priority: 1 },
        ...['terminos', 'privacidad', 'eliminacion-de-datos'].map((slug) => ({
            url: `${SITE_URL}/${slug}`,
            changeFrequency: 'yearly' as const,
            priority: 0.2,
        })),
    ];
}

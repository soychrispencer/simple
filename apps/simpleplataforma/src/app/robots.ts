import type { MetadataRoute } from 'next';
import { getSimpleAppBrand } from '@simple/config';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: { userAgent: '*', allow: '/', disallow: ['/auth', '/api'] },
        sitemap: `${getSimpleAppBrand('simpleplataforma').siteUrl}/sitemap.xml`,
    };
}

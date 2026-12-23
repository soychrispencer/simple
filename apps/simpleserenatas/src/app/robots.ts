import type { MetadataRoute } from 'next';
import { getSimpleAppBrand } from '@simple/config';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: { userAgent: '*', allow: '/', disallow: ['/panel', '/auth', '/api'] },
        sitemap: `${getSimpleAppBrand('simpleserenatas').siteUrl}/sitemap.xml`,
    };
}

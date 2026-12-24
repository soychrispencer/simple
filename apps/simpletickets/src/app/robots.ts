import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/public-server';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [{ userAgent: '*', allow: '/', disallow: ['/panel', '/auth', '/api', '/orden', '/entrada', '/embed', '/preferencias'] }],
        sitemap: `${SITE_URL}/sitemap.xml`,
    };
}

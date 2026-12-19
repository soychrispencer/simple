import type { MetadataRoute } from 'next';
import { TIENDAS_SITE_URL } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            disallow: ['/api/', '/auth/', '/panel/', '/checkout/', '/carrito'],
        },
        sitemap: `${TIENDAS_SITE_URL}/sitemap.xml`,
        host: TIENDAS_SITE_URL,
    };
}

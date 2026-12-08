import type { MetadataRoute } from 'next';
import { FANS_SITE_URL } from '@/lib/site-url';

export default function robots(): MetadataRoute.Robots {
    return {
        rules: {
            userAgent: '*',
            allow: '/',
            // Áreas privadas o personales: no aportan a buscadores.
            disallow: ['/api/', '/auth/', '/studio', '/agencia', '/cuenta', '/mensajes', '/actividad', '/biblioteca'],
        },
        sitemap: `${FANS_SITE_URL}/sitemap.xml`,
        host: FANS_SITE_URL,
    };
}

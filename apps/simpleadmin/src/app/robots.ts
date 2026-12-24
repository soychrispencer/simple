import type { MetadataRoute } from 'next';

/** El panel interno no debe aparecer en buscadores. */
export default function robots(): MetadataRoute.Robots {
    return { rules: { userAgent: '*', disallow: '/' } };
}

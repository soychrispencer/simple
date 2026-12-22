import type { MetadataRoute } from 'next';
import { LANDING_RUBROS } from '@/lib/landing-rubros';

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleagenda.app').replace(/\/$/, '');

export default function sitemap(): MetadataRoute.Sitemap {
    const now = new Date();
    return [
        {
            url: APP_URL,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 1,
        },
        ...LANDING_RUBROS.map((rubro) => ({
            url: `${APP_URL}/para/${rubro.slug}`,
            lastModified: now,
            changeFrequency: 'monthly' as const,
            priority: 0.8,
        })),
        {
            url: `${APP_URL}/novedades`,
            lastModified: now,
            changeFrequency: 'weekly',
            priority: 0.5,
        },
        {
            url: `${APP_URL}/terminos`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.3,
        },
        {
            url: `${APP_URL}/privacidad`,
            lastModified: now,
            changeFrequency: 'monthly',
            priority: 0.3,
        },
    ];
}

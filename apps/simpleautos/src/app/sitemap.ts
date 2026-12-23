import type { MetadataRoute } from 'next';
import { fetchMarketplaceSitemapEntries } from '@simple/utils';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://simpleautos.app';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    return [
        { url: BASE_URL, changeFrequency: 'daily', priority: 1 },
        { url: `${BASE_URL}/ventas`, changeFrequency: 'hourly', priority: 0.9 },
        { url: `${BASE_URL}/arriendos`, changeFrequency: 'hourly', priority: 0.9 },
        { url: `${BASE_URL}/subastas`, changeFrequency: 'hourly', priority: 0.8 },
        { url: `${BASE_URL}/blog`, changeFrequency: 'weekly', priority: 0.6 },
        { url: `${BASE_URL}/nosotros`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/contacto`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/faq`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/servicios`, changeFrequency: 'monthly', priority: 0.5 },
        { url: `${BASE_URL}/productos`, changeFrequency: 'monthly', priority: 0.5 },
        { url: `${BASE_URL}/simulador-credito-automotriz`, changeFrequency: 'monthly', priority: 0.65 },
        { url: `${BASE_URL}/terminos`, changeFrequency: 'yearly', priority: 0.2 },
        { url: `${BASE_URL}/privacidad`, changeFrequency: 'yearly', priority: 0.2 },
        ...(await fetchMarketplaceSitemapEntries('autos', BASE_URL)),
    ];
}

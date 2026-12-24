import type { MetadataRoute } from 'next';
import { fetchMarketplaceSitemapEntries } from '@simple/utils';

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://simplepropiedades.app';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    return [
        { url: BASE_URL, changeFrequency: 'daily', priority: 1 },
        { url: `${BASE_URL}/ventas`, changeFrequency: 'hourly', priority: 0.9 },
        { url: `${BASE_URL}/arriendos`, changeFrequency: 'hourly', priority: 0.9 },
        { url: `${BASE_URL}/proyectos`, changeFrequency: 'daily', priority: 0.8 },
        { url: `${BASE_URL}/alianzas-inmobiliarias`, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${BASE_URL}/descubre`, changeFrequency: 'daily', priority: 0.7 },
        { url: `${BASE_URL}/blog`, changeFrequency: 'weekly', priority: 0.6 },
        { url: `${BASE_URL}/nosotros`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/contacto`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/faq`, changeFrequency: 'monthly', priority: 0.4 },
        { url: `${BASE_URL}/servicios`, changeFrequency: 'monthly', priority: 0.5 },
        { url: `${BASE_URL}/productos`, changeFrequency: 'weekly', priority: 0.5 },
        { url: `${BASE_URL}/servicios/venta-asistida`, changeFrequency: 'monthly', priority: 0.5 },
        { url: `${BASE_URL}/simulador-hipotecario`, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${BASE_URL}/terminos`, changeFrequency: 'yearly', priority: 0.2 },
        { url: `${BASE_URL}/privacidad`, changeFrequency: 'yearly', priority: 0.2 },
        ...(await fetchMarketplaceSitemapEntries('propiedades', BASE_URL)),
    ];
}

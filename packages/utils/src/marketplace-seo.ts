import { publicFetch } from './api-client.js';
import { resolveAppMediaUrl } from './media-url.js';
import type { PublicOperatorProductItem } from './operator-product-config.js';
import type { PublicOperatorServiceItem } from './operator-service-config.js';

type MarketplaceVertical = 'autos' | 'propiedades';
type SitemapEntry = { url: string; lastModified?: Date; changeFrequency: 'daily' | 'weekly'; priority: number };

/** Avisos, servicios y productos publicados, para que los buscadores los encuentren desde el sitemap. */
export async function fetchMarketplaceSitemapEntries(vertical: MarketplaceVertical, baseUrl: string): Promise<SitemapEntry[]> {
    const [listings, services, products] = await Promise.all([
        publicFetch<{ items?: Array<{ href: string; updatedAt?: number }> }>(`/api/public/listings?vertical=${vertical}&limit=120`),
        publicFetch<{ items?: Array<{ id: string }> }>(`/api/public/services?vertical=${vertical}`),
        publicFetch<{ items?: Array<{ id: string }> }>(`/api/public/products?vertical=${vertical}`),
    ]);
    return [
        ...(listings?.items ?? []).map((item) => ({
            url: `${baseUrl}${item.href}`,
            ...(item.updatedAt ? { lastModified: new Date(item.updatedAt) } : {}),
            changeFrequency: 'daily' as const,
            priority: 0.8,
        })),
        ...(services?.items ?? []).map((item) => ({
            url: `${baseUrl}/servicios/${encodeURIComponent(item.id)}`,
            changeFrequency: 'weekly' as const,
            priority: 0.6,
        })),
        ...(products?.items ?? []).map((item) => ({
            url: `${baseUrl}/productos/${encodeURIComponent(item.id)}`,
            changeFrequency: 'weekly' as const,
            priority: 0.6,
        })),
    ];
}

/** Datos de un servicio o producto para el título y la vista previa de su página. */
export async function fetchCatalogItemSeo(vertical: MarketplaceVertical, kind: 'services' | 'products', id: string) {
    const data = await publicFetch<{ item?: PublicOperatorServiceItem | PublicOperatorProductItem }>(
        `/api/public/${kind}/${encodeURIComponent(id)}?vertical=${vertical}`,
    );
    const item = data?.item;
    if (!item) return null;
    const place = item.provider.city ? ` en ${item.provider.city}` : '';
    return {
        title: `${item.name} · ${item.provider.name}`,
        description: item.description || `${item.name} de ${item.provider.name}${place}.`,
        image: resolveAppMediaUrl(item.imageUrl) ?? resolveAppMediaUrl(item.provider.coverImageUrl),
    };
}

import { cookies, headers } from 'next/headers';
import { fetchFeaturedBoostedServer, fetchPublicOperatorCatalog, fetchPublicOperatorProducts, serverFetch, toSearchParams, type PublicLoader } from '@simple/utils';
import type { MarketplaceListingView } from './marketplace-listing-page.js';

/**
 * Cómo ver el listado, resuelto antes de enviar la página para que no cambie a la vista de la persona:
 * la que eligió antes o, sin elección, lista en el celular y tarjetas en pantallas grandes.
 */
export async function readListingView(appId: string, views: MarketplaceListingView[]): Promise<MarketplaceListingView> {
    const saved = (await cookies()).get(`${appId}-vista`)?.value as MarketplaceListingView | undefined;
    if (saved && views.includes(saved)) return saved;
    return /Mobi|Android/i.test((await headers()).get('user-agent') ?? '') ? 'list' : 'grid';
}

export type CatalogPageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function catalogRequest(searchParams: CatalogPageProps['searchParams']) {
    const params = toSearchParams(await searchParams);
    const filters = {
        q: params.get('q')?.trim() || undefined,
        category: params.get('category') || undefined,
        region: params.get('region') || undefined,
        commune: params.get('commune') || undefined,
    };
    const load: PublicLoader = (path) => serverFetch(path, Object.values(filters).some(Boolean) ? 0 : 60);
    return { filters, load };
}

/** Servicios y destacados, listos antes de enviar la página. */
export async function loadServicesPage(vertical: 'autos' | 'propiedades', searchParams: CatalogPageProps['searchParams']) {
    const { filters, load } = await catalogRequest(searchParams);
    const [result, boosted] = await Promise.all([
        fetchPublicOperatorCatalog(vertical, filters, load),
        fetchFeaturedBoostedServer(vertical, 'services', 12),
    ]);
    return { initial: result.ok ? result.catalog : null, boosted };
}

/** Productos y destacados, listos antes de enviar la página. */
export async function loadProductsPage(vertical: 'autos' | 'propiedades', searchParams: CatalogPageProps['searchParams']) {
    const { filters, load } = await catalogRequest(searchParams);
    const [result, boosted] = await Promise.all([
        fetchPublicOperatorProducts(vertical, filters, load),
        fetchFeaturedBoostedServer(vertical, 'products', 12),
    ]);
    return { initial: result.ok ? result.products : null, boosted };
}

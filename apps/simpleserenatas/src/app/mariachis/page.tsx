import { buildSimplePageMetadata } from '@simple/config';
import { boostKeysFromFeatured, boostSlugsFromFeatured, fetchFeaturedBoostedServer, serverFetch, toSearchParams } from '@simple/utils';
import { PublicMarketplacePage } from '@/components/public/public-marketplace-page';
import { marketplaceApiFilters, parseMarketplaceSearchParams } from '@/lib/marketplace-search';
import { marketplaceGroupsPath, type MarketplaceGroupsPage } from '@/lib/serenatas-api';

export const metadata = buildSimplePageMetadata('simpleserenatas', {
    title: 'Mariachis en Chile',
    description: 'Explora mariachis por región, comuna y disponibilidad. Compara servicios y solicita tu serenata.',
});

export default async function MariachisCatalogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const params = toSearchParams(await searchParams);
    const path = marketplaceGroupsPath(marketplaceApiFilters(parseMarketplaceSearchParams(params)));
    const [initial, featured] = await Promise.all([
        serverFetch<MarketplaceGroupsPage>(`/api/serenatas${path}`, 30),
        fetchFeaturedBoostedServer('serenatas', 'marketplace', 12),
    ]);
    return (
        <PublicMarketplacePage
            key={params.toString()}
            initial={initial}
            boostedOrder={[...boostKeysFromFeatured(featured), ...boostSlugsFromFeatured(featured)]}
        />
    );
}

import { fetchFeaturedBoostedServer, serverFetch, type FeaturedBoostItem } from '@simple/utils';
import { sortMarketplaceGroups } from '@/lib/marketplace-group-display';
import { marketplaceGroupsPath, type MarketplaceGroupsPage, type ProviderGroup } from '@/lib/serenatas-api';

const FEATURED_COUNT = 6;

export type FeaturedGroup = ProviderGroup & { boosted?: boolean };

function slugFromHref(href: string): string {
    return href.replace(/^\//, '').split('?')[0]?.trim() ?? '';
}

function parseStartingPrice(priceLabel: string): number | null {
    const digits = priceLabel.replace(/[^\d]/g, '');
    if (!digits) return null;
    const value = Number.parseInt(digits, 10);
    return Number.isFinite(value) ? value : null;
}

function mapBoostToGroup(item: FeaturedBoostItem): FeaturedGroup {
    const subtitleParts = item.subtitle.split(' · ').map((part) => part.trim()).filter(Boolean);
    const comunaBase = subtitleParts[0] ?? null;
    const region = subtitleParts[1] ?? (item.location !== 'Chile' ? item.location : null);
    const imageUrls = item.imageUrls ?? [];
    const coverUrl = imageUrls[0] ?? item.imageUrl ?? null;
    const logoUrl = imageUrls[1] ?? item.imageUrl ?? null;
    const now = new Date().toISOString();

    return {
        id: item.id,
        ownerUserId: item.owner?.id ?? '',
        ownerId: item.owner?.id ?? null,
        name: item.title,
        slug: slugFromHref(item.href),
        description: null,
        logoUrl,
        coverUrl,
        phone: item.owner?.phone ?? null,
        whatsapp: null,
        publicEmail: item.owner?.email ?? null,
        websiteUrl: null,
        instagramUrl: null,
        facebookUrl: null,
        linkedinUrl: null,
        tiktokUrl: null,
        youtubeUrl: null,
        twitterUrl: null,
        region,
        comunaBase,
        countryCode: 'CL',
        serviceComunas: comunaBase ? [comunaBase] : [],
        status: 'active',
        isVerified: false,
        ratingAverage: 0,
        ratingCount: 0,
        startingPrice: parseStartingPrice(item.price),
        activeServicesCount: 0,
        servicesPreview: [],
        createdAt: now,
        updatedAt: now,
        boosted: true,
    };
}

function findGroupMatch(
    item: FeaturedBoostItem,
    catalogById: Map<string, ProviderGroup>,
    catalogBySlug: Map<string, ProviderGroup>,
): FeaturedGroup | null {
    const fromCatalog = catalogById.get(item.id) ?? catalogBySlug.get(slugFromHref(item.href));
    if (!fromCatalog) return null;
    return { ...fromCatalog, boosted: true };
}

/** Los de la portada: primero los destacados pagados y después los mejor valorados. `null` si no se pudieron cargar. */
export async function loadFeaturedGroups(): Promise<FeaturedGroup[] | null> {
    const [landingBoosted, marketplaceBoosted, catalogResponse] = await Promise.all([
        fetchFeaturedBoostedServer('serenatas', 'landing', FEATURED_COUNT),
        fetchFeaturedBoostedServer('serenatas', 'marketplace', FEATURED_COUNT),
        serverFetch<MarketplaceGroupsPage>(`/api/serenatas${marketplaceGroupsPath({ limit: 48, offset: 0 })}`),
    ]);
    const items: FeaturedGroup[] = [];
    const seenKeys = new Set<string>();

    const catalog = catalogResponse?.items ?? [];
    const catalogById = new Map(catalog.map((group) => [group.id, group]));
    const catalogBySlug = new Map(catalog.map((group) => [group.slug, group]));

    const appendBoostItems = (boostItems: FeaturedBoostItem[]) => {
        for (const item of boostItems) {
            if (items.length >= FEATURED_COUNT) break;
            const key = item.id || slugFromHref(item.href);
            if (!key || seenKeys.has(key)) continue;

            const matched = findGroupMatch(item, catalogById, catalogBySlug);
            if (matched) {
                items.push(matched);
                seenKeys.add(matched.id);
                seenKeys.add(matched.slug);
                continue;
            }

            const mapped = mapBoostToGroup(item);
            if (!mapped.slug) continue;
            items.push(mapped);
            seenKeys.add(mapped.id);
            seenKeys.add(mapped.slug);
        }
    };

    appendBoostItems(landingBoosted);

    appendBoostItems(marketplaceBoosted);
    if (!catalogResponse && items.length === 0) return null;

    for (const group of sortMarketplaceGroups(catalog, 'recommended')) {
        if (items.length >= FEATURED_COUNT) break;
        if (seenKeys.has(group.id) || seenKeys.has(group.slug)) continue;
        items.push({ ...group, boosted: false });
        seenKeys.add(group.id);
        seenKeys.add(group.slug);
    }

    return items;
}

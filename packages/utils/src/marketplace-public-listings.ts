import type { PublicBusinessPaymentMethods } from './business-payment-methods.js';
import { publicFetch, serverFetch } from './api-client.js';

type MarketplaceVertical = 'autos' | 'propiedades';

export type MarketplacePublicListing<Section extends string = string> = {
    id: string;
    vertical: MarketplaceVertical;
    section: Section;
    sectionLabel: string;
    title: string;
    description: string;
    price: string;
    /** Precio lista tachado cuando hay oferta. */
    priceOriginal?: string | null;
    /** Porcentaje de descuento (1–99) si hay oferta. */
    discountPercent?: number | null;
    href: string;
    location: string;
    views: number;
    favs: number;
    leads: number;
    days: number;
    publishedAgo: string;
    updatedAt: number;
    images: string[];
    videoUrl?: string | null;
    summary: string[];
    /** Solo Autos. */
    year?: string | null;
    /** Solo Autos: Usado, Seminuevo, Nuevo… */
    condition?: string | null;
    /** Solo Propiedades. */
    availabilityStatus?: 'confirmed' | 'to_confirm';
    availabilityVerifiedAt?: string | null;
    seller: {
        id: string;
        name: string;
        username: string;
        profileHref: string | null;
        avatarUrl?: string | null;
        email: string;
        phone: string | null;
        whatsapp?: string | null;
    } | null;
};

export type MarketplacePublicProfile = {
    id: string;
    ownerUserId: string;
    name: string;
    username: string;
    vertical: MarketplaceVertical;
    accountKind: 'individual' | 'independent' | 'company';
    accountKindLabel: string;
    subscriptionPlanId: 'free' | 'pro' | 'enterprise';
    subscriptionPlanName: string;
    headline: string | null;
    bio: string | null;
    companyName: string | null;
    website: string | null;
    email: string;
    phone: string | null;
    whatsapp: string | null;
    addressLine: string | null;
    city: string | null;
    region: string | null;
    locationLabel: string | null;
    coverImageUrl: string | null;
    avatarImageUrl: string | null;
    socialLinks: {
        instagram: string | null;
        facebook: string | null;
        linkedin: string | null;
        youtube: string | null;
        tiktok: string | null;
        x: string | null;
    };
    businessHours: Array<{
        day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
        open: string | null;
        close: string | null;
        closed: boolean;
    }>;
    scheduleNote: string | null;
    alwaysOpen: boolean;
    specialties: string[];
    activeListings: number;
    totalViews: number;
    totalFavorites: number;
    followers: number;
    paymentMethods?: PublicBusinessPaymentMethods | null;
};

type ProfileCatalogService = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    color: string | null;
    category: string;
    pricingMode: 'fixed' | 'quote';
    price: string | null;
    promoPrice: string | null;
    currency: string;
    durationMinutes: number | null;
    isOnline: boolean;
    isPresential: boolean;
};

type ProfileCatalogPack = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    sessionsCount: number;
    price: string;
    promoPrice: string | null;
    currency: string;
    appliesTo: 'all' | 'services';
    serviceIds: string[];
    validityDays: number | null;
};

type ProfileCatalogPromotion = {
    id: string;
    label: string;
    description: string | null;
    discountType: 'percent' | 'fixed';
    discountValue: string;
    appliesTo: 'all' | 'services';
    serviceIds: string[];
    startsAt: string | null;
    endsAt: string | null;
};

type ProfileCatalogProduct = {
    id: string;
    name: string;
    description: string | null;
    imageUrl: string | null;
    category: string;
    price: string;
    promoPrice: string | null;
    currency: string;
    stock: number | null;
    sku: string | null;
};

export type MarketplacePublicProfileCatalog = {
    services: ProfileCatalogService[];
    packs: ProfileCatalogPack[];
    promotions: ProfileCatalogPromotion[];
    products: ProfileCatalogProduct[];
};

type ProfileResponse<Section extends string> = Partial<MarketplacePublicProfileCatalog> & {
    profile?: MarketplacePublicProfile;
    listings?: MarketplacePublicListing<Section>[];
};

/** Publicaciones consideradas "recién llegadas" en la portada (días desde que se publicaron). */
const RECENT_LISTING_MAX_DAYS = 30;

export function selectRecentPublicListings<Item extends { days: number; updatedAt: number }>(listings: Item[], limit = 30): Item[] {
    return listings
        .filter((item) => item.days <= RECENT_LISTING_MAX_DAYS)
        .sort((a, b) => a.days - b.days || b.updatedAt - a.updatedAt)
        .slice(0, limit);
}

/** Publicaciones y perfiles públicos de una app de avisos. */
export function createPublicListingsClient<Section extends string, Filters extends Partial<Record<string, string>>>(vertical: MarketplaceVertical) {
    const listingsPath = (section?: Section, filters?: Filters) => {
        const params = new URLSearchParams({ vertical });
        if (section) params.set('section', section);
        for (const [key, value] of Object.entries(filters ?? {})) {
            if (value) params.set(key, value);
        }
        return `/api/public/listings?${params.toString()}`;
    };

    return {
        /** Lo mismo que `fetchPublicListings`, para páginas que se arman en el servidor. */
        async loadPublicListings(section?: Section, filters?: Filters): Promise<MarketplacePublicListing<Section>[] | null> {
            const filtered = Object.values(filters ?? {}).some(Boolean);
            const data = await serverFetch<{ items?: MarketplacePublicListing<Section>[] }>(listingsPath(section, filters), filtered ? 0 : 30);
            return Array.isArray(data?.items) ? data.items : null;
        },

        /** Devuelve `null` si no se pudo cargar, para no confundir una falla con una búsqueda sin resultados. */
        async fetchPublicListings(section?: Section, filters?: Filters): Promise<MarketplacePublicListing<Section>[] | null> {
            const data = await publicFetch<{ items?: MarketplacePublicListing<Section>[] }>(listingsPath(section, filters));
            return Array.isArray(data?.items) ? data.items : null;
        },

        async fetchPublicListing(slug: string): Promise<MarketplacePublicListing<Section> | null> {
            const data = await publicFetch<{ item?: MarketplacePublicListing<Section> }>(`/api/public/listings/${encodeURIComponent(slug)}?vertical=${vertical}`);
            return data?.item ?? null;
        },

        async fetchPublicProfile(username: string) {
            const data = await publicFetch<ProfileResponse<Section>>(`/api/public/profiles/${encodeURIComponent(username)}?vertical=${vertical}`);
            if (!data?.profile || !Array.isArray(data.listings)) return null;
            const catalog: MarketplacePublicProfileCatalog = {
                services: data.services ?? [],
                packs: data.packs ?? [],
                promotions: data.promotions ?? [],
                products: data.products ?? [],
            };
            return { profile: data.profile, listings: data.listings, catalog };
        },
    };
}

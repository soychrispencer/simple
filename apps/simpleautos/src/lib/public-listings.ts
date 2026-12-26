import { createPublicListingsClient, type MarketplacePublicListing } from '@simple/utils';

export type PublicListingSection = 'sale' | 'rent' | 'auction';
export type PublicListing = MarketplacePublicListing<PublicListingSection>;

export type PublicListingsFilters = {
    q?: string;
    region?: string;
    commune?: string;
    price_from?: string;
    price_to?: string;
    brand?: string;
    model?: string;
    year_from?: string;
    year_to?: string;
    fuel?: string;
    vehicle_type?: string;
    motorcycle_type?: string;
    truck_type?: string;
    truck_body_type?: string;
    bus_type?: string;
    machinery_type?: string;
    nautical_type?: string;
    aerial_type?: string;
};

const FILTER_KEYS = [
    'q', 'region', 'commune', 'price_from', 'price_to', 'brand', 'model', 'year_from', 'year_to', 'fuel', 'vehicle_type',
    'motorcycle_type', 'truck_type', 'truck_body_type', 'bus_type', 'machinery_type', 'nautical_type', 'aerial_type',
] as const satisfies ReadonlyArray<keyof PublicListingsFilters>;

/** Los filtros y el tipo de aviso que vienen en la dirección de la página. */
export function parseVehicleListingSearchParams(params: { get(key: string): string | null }) {
    const section = params.get('section');
    return {
        section: section === 'sale' || section === 'rent' || section === 'auction' ? section : undefined,
        filters: Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key)] as const).filter(([, value]) => value)) as PublicListingsFilters,
    } satisfies { section?: PublicListingSection; filters: PublicListingsFilters };
}

export const { loadPublicListings, fetchPublicListings, fetchPublicListing, fetchPublicProfile } = createPublicListingsClient<PublicListingSection, PublicListingsFilters>('autos');

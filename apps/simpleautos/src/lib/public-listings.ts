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

export const { fetchPublicListings, fetchPublicListing, fetchPublicProfile } = createPublicListingsClient<PublicListingSection, PublicListingsFilters>('autos');

import { createPublicListingsClient, type MarketplacePublicListing } from '@simple/utils';

export type PublicListingSection = 'sale' | 'rent' | 'project';
export type PublicListing = MarketplacePublicListing<PublicListingSection>;

export type PublicListingsFilters = {
    q?: string;
    region?: string;
    commune?: string;
    price_from?: string;
    price_to?: string;
    property_type?: string;
    bedrooms?: string;
    bathrooms?: string;
    parking?: string;
    min_area?: string;
    sales_stage?: string;
    delivery_status?: string;
};

export const { loadPublicListings, fetchPublicListings, fetchPublicListing, fetchPublicProfile } = createPublicListingsClient<PublicListingSection, PublicListingsFilters>('propiedades');

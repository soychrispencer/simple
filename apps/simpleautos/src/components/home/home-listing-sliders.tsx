'use client';

import { BoostedListingsSlider, RecentListingsSlider, type ListingSliderSection, type MarketplaceCardData } from '@simple/ui/marketplace';
import VehicleListingCard from '@/components/listings/vehicle-listing-card';
import { fetchPublicListings, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: ListingSliderSection<PublicListingSection>[] = [
    { key: 'sale', label: 'Ventas', badge: 'Venta', href: '/ventas?section=sale' },
    { key: 'rent', label: 'Arriendos', badge: 'Arriendo', href: '/arriendos' },
    { key: 'auction', label: 'Subastas', badge: 'Subasta', href: '/subastas' },
];

const renderCard = (data: MarketplaceCardData<PublicListingSection>) => (
    <VehicleListingCard data={data} mode="grid" />
);

export function HomeListingSliders({ section }: { section: PublicListingSection }) {
    return (
        <>
            <BoostedListingsSlider vertical="autos" sections={SECTIONS} section={section} renderCard={renderCard} />
            <RecentListingsSlider
                sections={SECTIONS}
                section={section}
                fetchListings={fetchPublicListings}
                renderCard={renderCard}
            />
        </>
    );
}

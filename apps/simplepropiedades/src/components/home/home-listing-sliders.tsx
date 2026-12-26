'use client';

import { BoostedListingsSlider, RecentListingsSlider, type InitialHomeListings, type ListingSliderSection, type MarketplaceCardData } from '@simple/ui/marketplace';
import PropertyListingCard from '@/components/listings/property-listing-card';
import { fetchPublicListings, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: ListingSliderSection<PublicListingSection>[] = [
    { key: 'sale', label: 'Ventas', badge: 'Venta', href: '/ventas' },
    { key: 'rent', label: 'Arriendos', badge: 'Arriendo', href: '/arriendos' },
    { key: 'project', label: 'Proyectos', badge: 'Proyecto', href: '/proyectos' },
];

const renderCard = (data: MarketplaceCardData<PublicListingSection>) => (
    <PropertyListingCard data={data} mode="grid" />
);

export function HomeListingSliders({ section, initial }: { section: PublicListingSection; initial: InitialHomeListings<PublicListingSection> }) {
    return (
        <>
            <BoostedListingsSlider vertical="propiedades" sections={SECTIONS} section={section} renderCard={renderCard} initial={initial.boosted} />
            <RecentListingsSlider
                sections={SECTIONS}
                section={section}
                fetchListings={fetchPublicListings}
                renderCard={renderCard}
                initial={initial.recent}
            />
        </>
    );
}

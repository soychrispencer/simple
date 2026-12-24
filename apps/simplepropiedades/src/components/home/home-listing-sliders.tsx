'use client';

import { orderPropertyCardTags } from '@simple/ui/listings';
import { BoostedListingsSlider, RecentListingsSlider, type ListingSliderSection, type SliderCardData } from '@simple/ui/marketplace';
import PropertyListingCard from '@/components/listings/property-listing-card';
import { fetchPublicListings, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: ListingSliderSection<PublicListingSection>[] = [
    { key: 'sale', label: 'Ventas', badge: 'Venta', href: '/ventas' },
    { key: 'rent', label: 'Arriendos', badge: 'Arriendo', href: '/arriendos' },
    { key: 'project', label: 'Proyectos', badge: 'Proyecto', href: '/proyectos' },
];

const renderCard = (data: SliderCardData<PublicListingSection>) => (
    <PropertyListingCard data={{ ...data, meta: orderPropertyCardTags(data.meta) }} mode="grid" />
);

export function HomeListingSliders() {
    return (
        <>
            <BoostedListingsSlider vertical="propiedades" sections={SECTIONS} renderCard={renderCard} />
            <RecentListingsSlider
                appName="SimplePropiedades"
                subtitle="Las últimas publicaciones de propiedades."
                sections={SECTIONS}
                fetchListings={fetchPublicListings}
                renderCard={renderCard}
            />
        </>
    );
}

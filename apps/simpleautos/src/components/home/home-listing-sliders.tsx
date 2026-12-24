'use client';

import { orderVehicleCardTags } from '@simple/ui/listings';
import { BoostedListingsSlider, RecentListingsSlider, type ListingSliderSection, type SliderCardData } from '@simple/ui/marketplace';
import VehicleListingCard from '@/components/listings/vehicle-listing-card';
import { fetchPublicListings, type PublicListingSection } from '@/lib/public-listings';

const SECTIONS: ListingSliderSection<PublicListingSection>[] = [
    { key: 'sale', label: 'Ventas', badge: 'Venta', href: '/ventas?section=sale' },
    { key: 'rent', label: 'Arriendos', badge: 'Arriendo', href: '/arriendos' },
    { key: 'auction', label: 'Subastas', badge: 'Subasta', href: '/subastas' },
];

const renderCard = (data: SliderCardData<PublicListingSection>) => (
    <VehicleListingCard data={{ ...data, meta: orderVehicleCardTags(data.meta) }} mode="grid" />
);

export function HomeListingSliders() {
    return (
        <>
            <BoostedListingsSlider vertical="autos" sections={SECTIONS} renderCard={renderCard} />
            <RecentListingsSlider
                appName="SimpleAutos"
                subtitle="Las últimas publicaciones de vehículos."
                sections={SECTIONS}
                fetchListings={fetchPublicListings}
                renderCard={renderCard}
            />
        </>
    );
}

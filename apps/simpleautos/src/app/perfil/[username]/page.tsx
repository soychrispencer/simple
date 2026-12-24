'use client';

import { MarketplacePublicProfilePage, publicListingToCard } from '@simple/ui/marketplace';
import VehicleListingCard, { type VehicleListingCardData } from '@/components/listings/vehicle-listing-card';
import { fetchPublicProfile } from '@/lib/public-listings';

export default function PublicProfilePage() {
    return (
        <MarketplacePublicProfilePage
            vertical="autos"
            fetchProfile={fetchPublicProfile}
            renderCard={(item) => <VehicleListingCard data={publicListingToCard(item)} mode="grid" />}
        />
    );
}

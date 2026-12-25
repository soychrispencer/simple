'use client';

import VehicleListingCard from '@/components/listings/vehicle-listing-card';
import { MarketplacePublicProfilePage, publicListingToCard } from '@simple/ui/marketplace';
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

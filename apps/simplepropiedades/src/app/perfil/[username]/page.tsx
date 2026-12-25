'use client';

import PropertyListingCard from '@/components/listings/property-listing-card';
import { MarketplacePublicProfilePage, publicListingToCard } from '@simple/ui/marketplace';
import { fetchPublicProfile } from '@/lib/public-listings';

export default function PublicProfilePage() {
    return (
        <MarketplacePublicProfilePage
            vertical="propiedades"
            fetchProfile={fetchPublicProfile}
            renderCard={(item) => <PropertyListingCard data={publicListingToCard(item)} mode="grid" />}
        />
    );
}

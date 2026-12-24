'use client';

import { MarketplacePublicProfilePage, publicListingToCard } from '@simple/ui/marketplace';
import PropertyListingCard, { type PropertyListingCardData } from '@/components/listings/property-listing-card';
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

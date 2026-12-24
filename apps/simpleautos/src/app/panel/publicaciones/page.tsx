'use client';

import { useAuth } from '@simple/auth';
import { orderVehicleCardTags } from '@simple/ui/listings';
import { MarketplaceMyListingsPage } from '@simple/ui/marketplace';
import type { PanelListing } from '@simple/utils';
import { ListingShareSheet } from '@/components/panel/listing-share-sheet';

function getListingTags(listing: PanelListing): string[] {
    const rawData = listing.rawData as any;
    const payload = rawData || {};
    const basic = payload.basic || {};
    const summary: string[] = [];
    
    // Extract vehicle tags matching API logic
    if (basic.year) summary.push(String(basic.year));
    if (basic.bodyType) summary.push(String(basic.bodyType));
    
    if (basic.mileage) {
        const mileage = parseInt(String(basic.mileage).replace(/[^\d]/g, ''), 10);
        if (!isNaN(mileage)) summary.push(`${mileage.toLocaleString('es-CL')} km`);
    }
    
    if (basic.fuelType) summary.push(String(basic.fuelType));
    if (basic.transmission) summary.push(String(basic.transmission));
    if (basic.condition) summary.push(String(basic.condition));
    
    return orderVehicleCardTags(summary);
}

export default function PublicacionesPage() {
    return (
        <MarketplaceMyListingsPage
            vertical="autos"
            auth={useAuth()}
            getTags={getListingTags}
            renderShareSheet={(listing, onClose) => <ListingShareSheet listing={listing} onClose={onClose} />}
        />
    );
}

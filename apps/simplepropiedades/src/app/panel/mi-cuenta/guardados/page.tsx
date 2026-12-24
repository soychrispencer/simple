'use client';

import { MarketplaceSavedListingsPage } from '@simple/ui/marketplace';
import PropertyListingCard from '@/components/listings/property-listing-card';
import { mapSavedListingToPropertyCard } from '@/lib/saved-listing-card';

export default function GuardadosCuentaPage() {
    return (
        <MarketplaceSavedListingsPage
            storageKey="simplepropiedades:panel:guardados:viewMode"
            countLabel={(count) => `${count} ${count === 1 ? 'propiedad guardada' : 'propiedades guardadas'}`}
            renderCard={(item, mode) => <PropertyListingCard data={mapSavedListingToPropertyCard(item)} mode={mode} />}
        />
    );
}

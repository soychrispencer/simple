'use client';

import { MarketplaceSavedListingsPage } from '@simple/ui/marketplace';
import VehicleListingCard from '@/components/listings/vehicle-listing-card';
import { mapSavedListingToVehicleCard } from '@/lib/saved-listing-card';

export default function GuardadosCuentaPage() {
    return (
        <MarketplaceSavedListingsPage
            storageKey="simpleautos:panel:guardados:viewMode"
            countLabel={(count) => `${count} ${count === 1 ? 'vehículo guardado' : 'vehículos guardados'}`}
            renderCard={(item, mode) => <VehicleListingCard data={mapSavedListingToVehicleCard(item)} mode={mode} />}
        />
    );
}

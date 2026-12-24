'use client';

import { useAuth } from '@simple/auth';
import { MarketplaceMyListingsPage } from '@simple/ui/marketplace';
import type { PanelListing } from '@simple/utils';
import { ListingShareSheet } from '@/components/panel/listing-share-sheet';

function getListingTags(listing: PanelListing): string[] {
    const rawData = listing.rawData as any;
    const payload = rawData || {};
    const setup = payload.setup || {};
    const basic = payload.basic || {};
    const project = payload.project || {};
    const summary: string[] = [];
    const isProject = listing.section === 'project' || setup.operationType === 'project';

    if (isProject) {
        if (project.projectName) summary.push(String(project.projectName));
        if (project.availableUnits) {
            const units = parseInt(String(project.availableUnits).replace(/[^\d]/g, ''), 10);
            if (!isNaN(units)) summary.push(`${units.toLocaleString('es-CL')} unidades`);
        }
        if (project.usableAreaFrom) {
            const from = parseInt(String(project.usableAreaFrom).replace(/[^\d]/g, ''), 10);
            if (!isNaN(from)) summary.push(`Desde ${from.toLocaleString('es-CL')} m²`);
        }
        return summary.slice(0, 4);
    }

    const propertyType = String(basic.propertyType || '');
    const rooms = parseInt(String((basic.rooms ?? basic.bedrooms) || '').replace(/[^\d]/g, ''), 10);
    const bathrooms = parseInt(String(basic.bathrooms || '').replace(/[^\d]/g, ''), 10);
    const parking = parseInt(String(basic.parkingSpaces || '').replace(/[^\d]/g, ''), 10);
    const storage = parseInt(String(basic.storageUnits || '').replace(/[^\d]/g, ''), 10);
    const residential = /casa|depto|departamento|townhouse|loft|penthouse|duplex|dúplex|studio|estudio/i.test(propertyType)
        || Number.isFinite(rooms)
        || Number.isFinite(bathrooms);

    if (residential) {
        if (Number.isFinite(rooms)) summary.push(`${rooms}D`);
        if (Number.isFinite(bathrooms)) summary.push(`${bathrooms}B`);
        if (Number.isFinite(parking)) summary.push(`${parking}E`);
        if (Number.isFinite(storage)) summary.push(`${storage}Bo`);
        return summary.slice(0, 4);
    }

    if (propertyType) summary.push(propertyType);
    const surface = parseInt(String(basic.totalArea || basic.surface || '').replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(surface)) summary.push(`${surface.toLocaleString('es-CL')} m²`);
    if (Number.isFinite(parking)) summary.push(`${parking}E`);
    return summary.slice(0, 4);
}

export default function PublicacionesPage() {
    return (
        <MarketplaceMyListingsPage
            vertical="propiedades"
            auth={useAuth()}
            getTags={getListingTags}
            teamAssignments
            renderShareSheet={(listing, onClose) => <ListingShareSheet listing={listing} onClose={onClose} />}
        />
    );
}

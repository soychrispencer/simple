'use client';

import { useEffect, useState } from 'react';
import { isListingSaved, subscribeSavedListings, toggleSavedListing } from '@simple/utils';

type SavedListingInput = Parameters<typeof toggleSavedListing>[0];

/** Guardar o quitar una publicación de la lista de la persona. Pide ingresar si hace falta. */
export function useSavedListing(listing: SavedListingInput, requireAuth: () => boolean) {
    const [saved, setSaved] = useState(false);

    useEffect(() => {
        const sync = () => setSaved(isListingSaved(listing.id));
        sync();
        return subscribeSavedListings(sync);
    }, [listing.id]);

    const toggle = async () => {
        if (!requireAuth()) return;
        const result = await toggleSavedListing(listing);
        if (result.ok) setSaved(result.saved);
    };

    return { saved, toggle };
}

'use client';

import { useState } from 'react';
import { parseNumberFromString } from '@simple/utils';
import type { MarketplaceListingView } from './marketplace-listing-page.js';

/** Vista elegida para el listado; se recuerda por un año. La primera llega del servidor (`readListingView`). */
export function useListingView(appId: string, initial: MarketplaceListingView) {
    const [view, setView] = useState(initial);

    const choose = (next: MarketplaceListingView) => {
        setView(next);
        document.cookie = `${appId}-vista=${next}; path=/; max-age=31536000; samesite=lax`;
    };

    return [view, choose] as const;
}

type Sortable = { price: string; views: number; updatedAt: number };

export function sortMarketplaceListings<Item extends Sortable>(items: Item[], sort: string): Item[] {
    const price = (item: Item) => parseNumberFromString(item.price) ?? 0;
    const next = [...items];
    if (sort === 'price_asc') return next.sort((a, b) => price(a) - price(b));
    if (sort === 'price_desc') return next.sort((a, b) => price(b) - price(a));
    if (sort === 'views') return next.sort((a, b) => b.views - a.views);
    return next.sort((a, b) => b.updatedAt - a.updatedAt);
}

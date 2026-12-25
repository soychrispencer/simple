'use client';

import { useEffect, useState } from 'react';
import { parseNumberFromString } from '@simple/utils';
import type { MarketplaceListingView } from './marketplace-listing-page.js';

/** Vista elegida para el listado; se recuerda. Sin elección: lista en el celular y tarjetas en pantallas grandes. */
export function useListingView(appId: string, views: MarketplaceListingView[]) {
    const storageKey = `${appId}:publicListings:view`;
    const [view, setView] = useState<MarketplaceListingView>('list');

    useEffect(() => {
        const saved = window.localStorage.getItem(storageKey) as MarketplaceListingView | null;
        if (saved && views.includes(saved)) setView(saved);
        else if (window.matchMedia('(min-width: 1024px)').matches) setView('grid');
        // Solo al entrar: la lista de vistas de cada app no cambia.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storageKey]);

    const choose = (next: MarketplaceListingView) => {
        setView(next);
        window.localStorage.setItem(storageKey, next);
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

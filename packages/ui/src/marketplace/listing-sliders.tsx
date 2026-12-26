'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
    fetchFeaturedBoosted,
    selectRecentPublicListings,
    type BoostSection,
    type FeaturedBoostItem,
    type MarketplacePublicListing,
} from '@simple/utils';
import { publicListingToCard, type MarketplaceCardData } from './listing-card-data.js';
import { ListingRow } from './listing-row.js';

const MAX_CARDS = 12;

export type ListingSliderSection<Section extends string> = { key: Section; label: string; badge: string; href: string };

type SliderProps<Section extends string> = {
    sections: ListingSliderSection<Section>[];
    /** Tipo de publicación elegido en el buscador. */
    section: Section;
    renderCard: (data: MarketplaceCardData<Section>) => ReactNode;
};

function boostedToCard<Section extends string>(item: FeaturedBoostItem, sections: ListingSliderSection<Section>[]): MarketplaceCardData<Section> {
    const section = sections.find(({ key }) => key === (item.section as string)) ?? sections[0];
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        discountPercent: item.discountPercent ?? undefined,
        subtitle: item.subtitle,
        meta: item.summary?.length
            ? item.summary
            : item.subtitle.split(/[•|;,]|\s+-\s+/g).map((part) => part.trim()).filter(Boolean),
        location: item.location,
        sellerName: item.owner?.name,
        badge: section.badge,
        variant: section.key,
        images: item.imageUrls?.length ? item.imageUrls : item.imageUrl ? [item.imageUrl] : [],
    };
}

/** Avisos de la primera sección, ya listos al llegar la página. */
export type InitialHomeListings<Section extends string> = {
    boosted: FeaturedBoostItem[];
    /** `null` si el servidor no los pudo cargar: se piden desde el navegador. */
    recent: MarketplacePublicListing<Section>[] | null;
};

/** Avisos impulsados en la portada. */
export function BoostedListingsSlider<Section extends string>({ vertical, sections, section, renderCard, initial }: SliderProps<Section> & {
    vertical: 'autos' | 'propiedades';
    initial?: FeaturedBoostItem[];
}) {
    const [items, setItems] = useState<FeaturedBoostItem[]>(initial ?? []);
    const ready = useRef(Boolean(initial?.length));
    const activeSection = sections.find(({ key }) => key === section) ?? sections[0];

    useEffect(() => {
        if (ready.current) {
            ready.current = false;
            return;
        }
        let active = true;
        void fetchFeaturedBoosted(vertical, section as BoostSection, MAX_CARDS).then((featured) => {
            if (active) setItems(featured.slice(0, MAX_CARDS));
        });
        return () => { active = false; };
    }, [vertical, section]);

    if (items.length === 0) return null;

    return (
        <ListingRow title="Destacados" href={activeSection.href} linkLabel="Ver todo">
            {items.map((item) => <div key={item.id} className="grid">{renderCard(boostedToCard(item, sections))}</div>)}
        </ListingRow>
    );
}

/** «Recién llegados»: lo último publicado. */
export function RecentListingsSlider<Section extends string>({ sections, section, fetchListings, renderCard, initial }: SliderProps<Section> & {
    fetchListings: (section: Section) => Promise<MarketplacePublicListing<Section>[] | null>;
    initial?: MarketplacePublicListing<Section>[] | null;
}) {
    const [items, setItems] = useState<MarketplacePublicListing<Section>[] | null>(initial ?? null);
    const ready = useRef(Boolean(initial));
    const activeSection = sections.find(({ key }) => key === section) ?? sections[0];

    useEffect(() => {
        if (ready.current) {
            ready.current = false;
            return;
        }
        let active = true;
        setItems(null);
        void fetchListings(section).then((listings) => {
            if (active) setItems(selectRecentPublicListings(listings ?? [], MAX_CARDS));
        });
        return () => { active = false; };
    }, [fetchListings, section]);

    if (items?.length === 0) {
        return (
            <div className="simple-card grid justify-items-start gap-1 p-6">
                <h2 className="text-xl font-semibold tracking-tight">Todavía no hay {activeSection.label.toLowerCase()}</h2>
                <p className="text-(--fg-muted)">Sé la primera persona en publicar.</p>
                <Link href="/panel/publicar" className="simple-link">Publicar gratis</Link>
            </div>
        );
    }

    return (
        <ListingRow title="Recién llegados" href={activeSection.href} linkLabel="Ver todo">
            {items === null
                ? Array.from({ length: 4 }, (_, index) => <div key={index} className="simple-listing min-h-80 animate-pulse" aria-hidden />)
                : items.map((item) => <div key={item.id} className="grid">{renderCard(publicListingToCard(item))}</div>)}
        </ListingRow>
    );
}

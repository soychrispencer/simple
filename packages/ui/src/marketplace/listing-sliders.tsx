'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import {
    fetchFeaturedBoosted,
    resolveListingSellerAvatarUrl,
    selectRecentPublicListings,
    type BoostSection,
    type FeaturedBoostItem,
    type MarketplacePublicListing,
} from '@simple/utils';
import { FeaturedBoostSliderSection } from '../featured/index.js';
import { FeaturedCardSwiper } from '../listings/index.js';

const MAX_CARDS = 30;

export type ListingSliderSection<Section extends string> = { key: Section; label: string; badge: string; href: string };

/** Datos de tarjeta comunes a todos los avisos; cada app los pinta con la suya. */
export type SliderCardData<Section extends string> = {
    id: string;
    href: string;
    title: string;
    price: string;
    priceOriginal?: string;
    discountPercent?: number;
    subtitle: string;
    meta: string[];
    location: string;
    sellerName: string;
    sellerMeta?: string;
    sellerAvatarUrl?: string;
    sellerProfileHref?: string;
    sellerIsFeatured?: boolean;
    badge: string;
    variant: Section;
    images: string[];
    videoUrl?: string;
    condition?: string;
    listedSince?: string;
    isSponsored?: boolean;
    engagement: { views24h: number; saves: number };
};

type SliderProps<Section extends string> = {
    sections: ListingSliderSection<Section>[];
    renderCard: (data: SliderCardData<Section>) => ReactNode;
};

function listedLabel(days: number): string {
    if (days === 0) return 'Publicado hoy';
    return days === 1 ? 'Publicado ayer' : `Publicado hace ${days} días`;
}

function recentToCard<Section extends string>(item: MarketplacePublicListing<Section>, appName: string): SliderCardData<Section> {
    const listed = listedLabel(item.days);
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        priceOriginal: item.priceOriginal ?? undefined,
        discountPercent: item.discountPercent ?? undefined,
        subtitle: item.description,
        meta: item.summary.slice(0, 5).filter((label) => !label.includes('Publicación Simple')),
        location: item.location || 'Chile',
        sellerName: item.seller?.name ?? appName,
        sellerMeta: listed,
        sellerAvatarUrl: resolveListingSellerAvatarUrl(item.seller),
        sellerProfileHref: item.seller?.profileHref ?? undefined,
        badge: item.sectionLabel,
        variant: item.section,
        images: item.images,
        videoUrl: item.videoUrl ?? undefined,
        condition: item.condition ?? undefined,
        listedSince: listed,
        engagement: { views24h: item.views, saves: item.favs },
    };
}

function boostedToCard<Section extends string>(item: FeaturedBoostItem, sections: ListingSliderSection<Section>[]): SliderCardData<Section> {
    const section = sections.find(({ key }) => key === (item.section as string)) ?? sections[0];
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        priceOriginal: item.priceOriginal ?? undefined,
        discountPercent: item.discountPercent ?? undefined,
        subtitle: item.subtitle,
        meta: item.summary?.length
            ? item.summary
            : item.subtitle.split(/[•|;,]|\s+-\s+/g).map((part) => part.trim()).filter(Boolean),
        location: item.location,
        sellerName: item.owner?.name || 'Vendedor',
        sellerAvatarUrl: resolveListingSellerAvatarUrl({ avatarUrl: item.owner?.avatar }),
        sellerIsFeatured: item.boosted,
        badge: section.badge,
        variant: section.key,
        images: item.imageUrls?.length ? item.imageUrls : item.imageUrl ? [item.imageUrl] : [],
        condition: item.condition ?? undefined,
        isSponsored: item.boosted,
        engagement: { views24h: 0, saves: 0 },
    };
}

/** Avisos impulsados en la portada. */
export function BoostedListingsSlider<Section extends string>({ vertical, sections, renderCard }: SliderProps<Section> & {
    vertical: 'autos' | 'propiedades';
}) {
    const [section, setSection] = useState<Section>(sections[0].key);
    const [items, setItems] = useState<FeaturedBoostItem[]>([]);
    const [loading, setLoading] = useState(true);
    const activeSection = sections.find(({ key }) => key === section) ?? sections[0];

    useEffect(() => {
        let active = true;
        setLoading(true);
        void fetchFeaturedBoosted(vertical, section as BoostSection, MAX_CARDS).then((featured) => {
            if (!active) return;
            setItems(featured.slice(0, MAX_CARDS));
            setLoading(false);
        });
        return () => { active = false; };
    }, [vertical, section]);

    const slides = useMemo(
        () => items.map((item) => ({ key: item.id, node: renderCard(boostedToCard(item, sections)) })),
        [items, renderCard, sections],
    );

    if (!loading && items.length === 0) return null;

    return (
        <FeaturedBoostSliderSection
            viewMoreHref={activeSection.href}
            viewMoreLabel={`Ver ${activeSection.label.toLowerCase()}`}
            tabs={sections.map(({ key, label }) => ({ key, label }))}
            activeTab={section}
            onTabChange={setSection}
            loading={loading}
            slides={slides}
            placeholderAspectClass="aspect-[3/4]"
        />
    );
}

/** «Recién llegados»: lo último publicado. */
export function RecentListingsSlider<Section extends string>({ appName, subtitle, sections, fetchListings, renderCard }: SliderProps<Section> & {
    appName: string;
    subtitle: string;
    fetchListings: (section: Section) => Promise<MarketplacePublicListing<Section>[] | null>;
}) {
    const [section, setSection] = useState<Section>(sections[0].key);
    const [items, setItems] = useState<MarketplacePublicListing<Section>[]>([]);
    const [loading, setLoading] = useState(true);
    const activeSection = sections.find(({ key }) => key === section) ?? sections[0];

    useEffect(() => {
        let active = true;
        setLoading(true);
        void fetchListings(section).then((listings) => {
            if (!active) return;
            setItems(selectRecentPublicListings(listings ?? [], MAX_CARDS));
            setLoading(false);
        });
        return () => { active = false; };
    }, [fetchListings, section]);

    const slides = useMemo(
        () => items.map((item) => ({ key: item.id, node: renderCard(recentToCard(item, appName)) })),
        [appName, items, renderCard],
    );

    if (!loading && items.length === 0) {
        return null;
    }

    return (
        <section className="min-w-0 overflow-x-hidden border-t border-(--border)">
            <div className="container-app section-marketing min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                    <div>
                        <h2 className="type-section-title text-(--fg)">
                            Recién llegados
                        </h2>
                        <p className="text-sm mt-1 text-(--fg-secondary)">
                            {subtitle}
                        </p>
                    </div>
                    <Link
                        href={activeSection.href}
                        className="text-sm font-medium inline-flex items-center gap-1 text-(--fg-muted)"
                    >
                        Ver {activeSection.label.toLowerCase()} <IconArrowRight size={12} />
                    </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2 mb-4">
                    {sections.map(({ key, label }) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setSection(key)}
                            className={`featured-boost-tab h-9 rounded-button border px-4 text-sm transition hover:border-(--border-strong) hover:bg-(--bg-subtle) hover:text-(--fg) ${
                                section === key ? 'featured-boost-tab--active' : ''
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>

                {loading ? null : (
                    <FeaturedCardSwiper items={slides} />
                )}
            </div>
        </section>
    );
}

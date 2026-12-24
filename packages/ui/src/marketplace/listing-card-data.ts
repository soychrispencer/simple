import type { MarketplacePublicListing } from '@simple/utils';

/** Datos de una tarjeta de publicación; cada app la pinta con la suya. */
export type MarketplaceCardData<Section extends string> = {
    id: string;
    href: string;
    title: string;
    price: string;
    discountPercent?: number;
    subtitle?: string;
    /** Características tal como se publicaron; la tarjeta elige cuáles mostrar. */
    meta: string[];
    location: string;
    sellerName?: string;
    badge: string;
    variant: Section;
    images: string[];
    videoUrl?: string;
};

export function publicListingToCard<Section extends string>(item: MarketplacePublicListing<Section>): MarketplaceCardData<Section> {
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        discountPercent: item.discountPercent ?? undefined,
        subtitle: item.description,
        meta: item.summary.filter((label) => !label.includes('Publicación Simple')),
        location: item.location || 'Chile',
        sellerName: item.seller?.name,
        badge: item.sectionLabel,
        variant: item.section,
        images: item.images,
        videoUrl: item.videoUrl ?? undefined,
    };
}

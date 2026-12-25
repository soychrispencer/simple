'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { MarketplaceReelListingCard, abbreviateListingSpecLabel, orderPropertyCardTags, useSavedListing } from '@simple/ui/listings';
import type { MarketplaceCardData } from '@simple/ui/marketplace';
import type { PublicListingSection } from '@/lib/public-listings';

export type PropertyListingCardData = MarketplaceCardData<PublicListingSection>;

type Props = {
    data: PropertyListingCardData;
    mode: 'grid' | 'list';
};

function variantLabel(variant: PublicListingSection): string {
    if (variant === 'rent') return 'Arriendo';
    if (variant === 'project') return 'Proyecto';
    return 'Venta';
}

/** Dormitorios, baños y superficie; en terrenos y locales, el tipo y la superficie. */
function buildDetails(data: PropertyListingCardData): string {
    const tags = orderPropertyCardTags(data.meta).map(abbreviateListingSpecLabel);
    const surface = tags.find((tag) => /m²/.test(tag)) ?? data.meta.find((tag) => /\d\s*m²/.test(tag));
    const main = tags.filter((tag) => tag !== surface).slice(0, surface ? 2 : 3);
    return (surface ? [...main, surface] : main).join(', ');
}

export default function PropertyListingCard({ data, mode }: Props) {
    const router = useRouter();
    const { requireAuth } = useAuth();
    const { saved, toggle } = useSavedListing({
        id: data.id,
        href: data.href,
        title: data.title,
        price: data.price,
        images: data.images,
        location: data.location,
        subtitle: data.subtitle,
        meta: data.meta,
        badge: data.badge,
        section: data.variant,
        videoUrl: data.videoUrl,
        sellerName: data.sellerName,
    }, requireAuth);

    return (
        <MarketplaceReelListingCard
            mode={mode === 'list' ? 'list' : 'grid'}
            accent="propiedades"
            href={data.href}
            title={data.title}
            price={data.price}
            discountPercent={data.discountPercent}
            location={data.location}
            images={data.images}
            videoUrl={data.videoUrl}
            videoThumbnail={data.images[0]}
            details={buildDetails(data)}
            chips={[{ label: variantLabel(data.variant) }]}
            isSaved={saved}
            onSave={() => void toggle()}
            onNavigate={() => router.push(data.href)}
            shareText={`Mira esta propiedad: ${data.title} - ${data.price}`}
            reportListingId={data.id}
        />
    );
}

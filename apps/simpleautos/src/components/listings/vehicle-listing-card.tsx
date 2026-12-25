'use client';

import { useRouter } from 'next/navigation';
import { useAuth } from '@simple/auth';
import { MarketplaceReelListingCard, orderVehicleCardTags, useSavedListing } from '@simple/ui/listings';
import type { MarketplaceCardData } from '@simple/ui/marketplace';
import type { PublicListingSection } from '@/lib/public-listings';

export type VehicleListingCardData = MarketplaceCardData<PublicListingSection>;

type Props = {
    data: VehicleListingCardData;
    mode: 'feed' | 'grid' | 'list';
};

function variantLabel(variant: PublicListingSection): string {
    if (variant === 'rent') return 'Arriendo';
    if (variant === 'auction') return 'Subasta';
    return 'Venta';
}

/** Año, kilometraje y, si falta alguno, la característica que siga. */
function buildDetails(data: VehicleListingCardData): string {
    const year = data.meta.find((entry) => /^\d{4}$/.test(entry.trim()));
    const km = data.meta.find((entry) => /\d\s*km$/i.test(entry.trim()));
    const main = [year, km].filter((entry): entry is string => Boolean(entry));
    const rest = orderVehicleCardTags(data.meta).filter((entry) => !main.includes(entry));
    return [...main, ...rest].slice(0, 2).join(', ');
}

export default function VehicleListingCard({ data, mode }: Props) {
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
            socialFeed={mode === 'feed'}
            accent="autos"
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
            shareText={`Mira este vehículo: ${data.title} - ${data.price}`}
            reportListingId={data.id}
        />
    );
}

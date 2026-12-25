'use client';

import { useMemo, type ReactNode } from 'react';
import MarketplaceReelListingCard from '../listing-card/marketplace-reel-listing-card';
import type { MarketplaceReelChip, MarketplaceReelSpec } from '../listing-card/marketplace-reel-listing-card';
import type { ListingAccent } from '../listing-card/types';

export type SimplePublishPreviewSpec = {
    icon: ReactNode;
    label: string;
};

export type SimplePublishPreviewCardProps = {
    badge: string;
    price: string;
    /** Badge de descuento junto al precio. */
    discountPercent?: number;
    title: string;
    location: string;
    accent?: ListingAccent;
    /** Fotos en orden de publicación (portada = primera). */
    photoUrls?: string[];
    /** Clip subido; se muestra primero como en la tarjeta real. */
    videoUrl?: string | null;
    /** @deprecated Usa `photoUrls` */
    coverUrl?: string | null;
    /** @deprecated Usa `videoUrl` */
    coverVideoUrl?: string | null;
    /** @deprecated Se calcula desde `photoUrls` y `videoUrl` */
    photoCount?: number;
    specs?: SimplePublishPreviewSpec[];
    extraChips?: MarketplaceReelChip[];
    className?: string;
};

export function SimplePublishPreviewCard({
    badge,
    price,
    discountPercent,
    title,
    location,
    accent = 'autos',
    photoUrls,
    videoUrl,
    coverUrl,
    coverVideoUrl,
    specs = [],
    extraChips = [],
    className,
}: SimplePublishPreviewCardProps) {
    const resolvedPhotos = useMemo(
        () => (photoUrls ?? (coverUrl ? [coverUrl] : [])).map((url) => url.trim()).filter(Boolean),
        [coverUrl, photoUrls],
    );
    const resolvedVideo = (videoUrl ?? coverVideoUrl ?? '').trim() || null;

    const reelSpecs = useMemo<MarketplaceReelSpec[]>(
        () => specs.slice(0, 4).map((spec) => ({ icon: spec.icon, label: spec.label })),
        [specs],
    );

    const chips = useMemo<MarketplaceReelChip[]>(
        () => [{ label: badge }, ...extraChips],
        [badge, extraChips],
    );

    return (
        <MarketplaceReelListingCard
            preview
            mode="grid"
            accent={accent}
            href="#preview"
            title={title}
            price={price}
            discountPercent={discountPercent}
            location={location}
            images={resolvedPhotos}
            videoUrl={resolvedVideo ?? undefined}
            specs={reelSpecs}
            chips={chips}
            onNavigate={() => undefined}
            shareText=""
            emptyMediaLabel="Agrega la portada"
            className={className}
        />
    );
}

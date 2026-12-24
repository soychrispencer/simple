'use client';

import { orderVehicleCardTags } from '@simple/ui/listings';
import { MarketplacePublicProfilePage } from '@simple/ui/marketplace';
import { resolveListingSellerAvatarUrl } from '@simple/utils';
import VehicleListingCard, { type VehicleListingCardData } from '@/components/listings/vehicle-listing-card';
import { fetchPublicProfile, type PublicListing } from '@/lib/public-listings';

function toCardData(item: PublicListing): VehicleListingCardData {
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        priceOriginal: item.priceOriginal ?? undefined,
        discountPercent: item.discountPercent ?? undefined,
        priceLabel: item.section === 'rent' ? 'Arriendo' : item.section === 'auction' ? 'Oferta actual' : 'Precio',
        subtitle: item.description,
        meta: orderVehicleCardTags(item.summary),
        location: item.location || 'Chile',
        sellerName: item.seller?.name ?? 'Cuenta SimpleAutos',
        sellerMeta: `Actualizado hace ${item.publishedAgo}`,
        sellerAvatarUrl: resolveListingSellerAvatarUrl(item.seller),
        sellerProfileHref: item.seller?.profileHref ?? undefined,
        badge: item.sectionLabel,
        variant: item.section,
        images: item.images,
        videoUrl: item.videoUrl ?? undefined,
        condition: item.condition ?? undefined,
        listedSince: `Actualizado hace ${item.publishedAgo}`,
        engagement: {
            views24h: item.views,
            saves: item.favs,
        },
    };
}

export default function PublicProfilePage() {
    return (
        <MarketplacePublicProfilePage
            vertical="autos"
            fetchProfile={fetchPublicProfile}
            renderCard={(item) => <VehicleListingCard data={toCardData(item)} mode="grid" />}
        />
    );
}

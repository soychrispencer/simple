'use client';

import { orderPropertyCardTags } from '@simple/ui/listings';
import { MarketplacePublicProfilePage } from '@simple/ui/marketplace';
import { resolveListingSellerAvatarUrl } from '@simple/utils';
import PropertyListingCard, { type PropertyListingCardData } from '@/components/listings/property-listing-card';
import { fetchPublicProfile, type PublicListing } from '@/lib/public-listings';

function toCardData(item: PublicListing): PropertyListingCardData {
    return {
        id: item.id,
        href: item.href,
        title: item.title,
        price: item.price,
        priceOriginal: item.priceOriginal ?? undefined,
        discountPercent: item.discountPercent ?? undefined,
        priceLabel: item.section === 'project' ? 'Proyecto' : item.section === 'rent' ? 'Arriendo' : 'Precio',
        subtitle: item.description,
        meta: orderPropertyCardTags(item.summary),
        highlights: item.summary,
        location: item.location || 'Chile',
        sellerName: item.seller?.name ?? 'Cuenta SimplePropiedades',
        sellerMeta: `Actualizado hace ${item.publishedAgo}`,
        sellerAvatarUrl: resolveListingSellerAvatarUrl(item.seller),
        sellerProfileHref: item.seller?.profileHref ?? undefined,
        badge: item.sectionLabel,
        variant: item.section,
        images: item.images,
        videoUrl: item.videoUrl ?? undefined,
        projectStatus: item.section === 'project'
            ? item.summary.find((tag) => /entrega|lanzamiento|preventa|en verde|en blanco|últimas unidades/i.test(tag))
            : undefined,
        ctaLabel: item.section === 'project' ? 'Consultar disponibilidad' : undefined,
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
            vertical="propiedades"
            fetchProfile={fetchPublicProfile}
            renderCard={(item) => <PropertyListingCard data={toCardData(item)} mode="grid" />}
        />
    );
}

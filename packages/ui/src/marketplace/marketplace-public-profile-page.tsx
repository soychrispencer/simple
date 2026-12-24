'use client';

import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import {
    isPublicProfileOperatorCatalogEmpty,
    isPublicProfileOperatorProductsEmpty,
    mapPublicProfileOperatorCatalog,
    mapPublicProfileOperatorProducts,
    type MarketplacePublicListing,
    type MarketplacePublicProfile,
    type MarketplacePublicProfileCatalog,
} from '@simple/utils';
import {
    BusinessOperatorProductsCatalog,
    BusinessOperatorServiceCatalog,
    PanelNotice,
    PUBLIC_PROFILE_CATALOG_EMPTY_MESSAGE,
    PUBLIC_PROFILE_PRODUCTS_EMPTY_MESSAGE,
} from '../panel/index.js';
import { getPublicProfileTodayState, initialsFromPublicProfileName, PublicProfileShell } from '../public-profile/index.js';

type MarketplacePublicProfilePageProps<Section extends string> = {
    vertical: 'autos' | 'propiedades';
    fetchProfile: (username: string) => Promise<{
        profile: MarketplacePublicProfile;
        listings: MarketplacePublicListing<Section>[];
        catalog: MarketplacePublicProfileCatalog;
    } | null>;
    renderCard: (item: MarketplacePublicListing<Section>) => ReactNode;
};

/** Perfil público de un vendedor: sus avisos, servicios y productos. */
export function MarketplacePublicProfilePage<Section extends string>({ vertical, fetchProfile, renderCard }: MarketplacePublicProfilePageProps<Section>) {
    const params = useParams<{ username: string }>();
    const username = Array.isArray(params?.username) ? params.username[0] : params?.username;
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState<Awaited<ReturnType<typeof fetchProfile>>>(null);

    useEffect(() => {
        if (!username) return;
        setLoading(true);
        void (async () => {
            const nextData = await fetchProfile(username);
            setData(nextData);
            setLoading(false);
        })();
    }, [fetchProfile, username]);

    const profile = data?.profile ?? null;

    if (loading) {
        return null;
    }

    if (!data || !profile) {
        return (
            <div className="container-app py-8">
                <PanelNotice tone="warning">No encontramos este perfil público.</PanelNotice>
            </div>
        );
    }

    const todayState = getPublicProfileTodayState(profile);

    return (
        <PublicProfileShell
            profile={profile}
            todayState={todayState}
            initials={initialsFromPublicProfileName(profile.name)}
            services={
                isPublicProfileOperatorCatalogEmpty(data.catalog) ? (
                    <PanelNotice tone="neutral">{PUBLIC_PROFILE_CATALOG_EMPTY_MESSAGE}</PanelNotice>
                ) : (
                    <BusinessOperatorServiceCatalog
                        vertical={vertical}
                        catalog={mapPublicProfileOperatorCatalog(profile, data.catalog)}
                    />
                )
            }
            products={
                isPublicProfileOperatorProductsEmpty(data.catalog.products) ? (
                    <PanelNotice tone="neutral">{PUBLIC_PROFILE_PRODUCTS_EMPTY_MESSAGE}</PanelNotice>
                ) : (
                    <BusinessOperatorProductsCatalog
                        vertical={vertical}
                        products={mapPublicProfileOperatorProducts(profile, data.catalog.products)}
                        showConsult={false}
                    />
                )
            }
            catalogTabs
            catalogTabCounts={{
                listings: data.listings.length,
                products: data.catalog.products.length,
                services: data.catalog.services.length + data.catalog.packs.length + data.catalog.promotions.length,
            }}
            listings={
                data.listings.length === 0 ? (
                    <PanelNotice tone="neutral">Este perfil no tiene publicaciones activas.</PanelNotice>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {data.listings.map((item) => <Fragment key={item.id}>{renderCard(item)}</Fragment>)}
                    </div>
                )
            }
        />
    );
}

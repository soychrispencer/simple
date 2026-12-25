'use client';

import { publicMariachiPath } from '@/lib/public-mariachi-routes';
import { serenatasApi } from '@/lib/serenatas-api';
import { MarketplaceAdvertisingPage } from '@simple/ui/panel';

async function fetchPublishedGroups() {
    const response = await serenatasApi.myProviderGroups();
    return response.ok ? response.items.filter((group) => group.status === 'active' && group.slug) : [];
}

async function fetchListingOptions() {
    return (await fetchPublishedGroups()).map((group) => ({ label: group.name, href: publicMariachiPath(group.slug) }));
}

async function fetchProfileSlug() {
    return (await fetchPublishedGroups())[0]?.slug ?? null;
}

export function PublicidadView() {
    return <MarketplaceAdvertisingPage vertical="serenatas" fetchListingOptions={fetchListingOptions} fetchProfileSlug={fetchProfileSlug} />;
}

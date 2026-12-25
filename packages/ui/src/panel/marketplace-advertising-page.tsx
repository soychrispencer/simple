'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { fetchMyPanelListings, getVerticalAdvertisingConfig, type AdvertisingVertical } from '@simple/utils';
import { MarketplaceBoostManager } from './marketplace-boost-manager.js';
import { MarketplaceCampaignBuilder, type MarketplaceCampaignBuilderProps } from './marketplace-campaign-builder.js';
import { PanelPageHeader } from './panel-display.js';
import { PanelPillNav } from './panel-navigation.js';

export type MarketplaceAdvertisingPageProps = {
    /** Lo que se puede promocionar. Sin esto, los avisos publicados de la persona. */
    fetchListingOptions?: MarketplaceCampaignBuilderProps['fetchListingOptions'];
    fetchProfileSlug?: MarketplaceCampaignBuilderProps['fetchProfileSlug'];
} & (
    | { vertical: 'autos' | 'propiedades' }
    | { vertical: AdvertisingVertical; fetchListingOptions: MarketplaceCampaignBuilderProps['fetchListingOptions'] }
);

async function fetchMarketplaceListings(vertical: 'autos' | 'propiedades') {
    const result = await fetchMyPanelListings(vertical);
    return result.items.filter((item) => item.href).map((item) => ({ label: item.title, href: item.href }));
}
const DEFAULT_LISTINGS = {
    autos: () => fetchMarketplaceListings('autos'),
    propiedades: () => fetchMarketplaceListings('propiedades'),
};

/** Promoción del panel: destacar avisos y crear campañas. Igual en todas las apps que venden publicidad. */
export function MarketplaceAdvertisingPage({ vertical, fetchListingOptions, fetchProfileSlug }: MarketplaceAdvertisingPageProps) {
    const { copy } = getVerticalAdvertisingConfig(vertical);
    const pathname = usePathname();
    const router = useRouter();
    const searchParams = useSearchParams();
    const activeTab = searchParams.get('tab') === 'campaigns' ? 'campaigns' : 'boost';
    const listings = fetchListingOptions ?? DEFAULT_LISTINGS[vertical as keyof typeof DEFAULT_LISTINGS];

    const setActiveTab = (tab: string) => {
        const nextParams = new URLSearchParams(searchParams.toString());
        nextParams.set('tab', tab);
        router.replace(`${pathname}?${nextParams}`);
    };

    return (
        <div className="container-app panel-page py-4 lg:pt-0 lg:pb-8">
            <PanelPageHeader title={copy.pageTitle} description={copy.pageDescription} />

            <div className="mb-6">
                <PanelPillNav
                    items={[
                        { key: 'boost', label: copy.boostTabLabel },
                        { key: 'campaigns', label: copy.campaignsTabLabel },
                    ]}
                    activeKey={activeTab}
                    onChange={setActiveTab}
                    breakpoint="md"
                    size="sm"
                    ariaLabel="Secciones de publicidad"
                />
            </div>

            {activeTab === 'boost'
                ? <MarketplaceBoostManager vertical={vertical} />
                : <MarketplaceCampaignBuilder vertical={vertical} fetchListingOptions={listings} fetchProfileSlug={fetchProfileSlug} />}
        </div>
    );
}

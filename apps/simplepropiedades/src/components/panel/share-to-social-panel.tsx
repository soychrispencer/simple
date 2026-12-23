'use client';

import type { ComponentProps } from 'react';
import { ShareToSocialPanel as SharedShareToSocialPanel } from '@simple/ui/integrations';
import { fetchPanelListingDetail, trackPortalIntegration } from '@/lib/panel-listings';
import { social } from '@/lib/social';

type Props = Omit<ComponentProps<typeof SharedShareToSocialPanel>, 'social' | 'fetchListing' | 'trackPortal' | 'brandName'>;

export function ShareToSocialPanel(props: Props) {
    return (
        <SharedShareToSocialPanel
            {...props}
            brandName="SimplePropiedades"
            social={social}
            fetchListing={fetchPanelListingDetail}
            trackPortal={trackPortalIntegration}
        />
    );
}

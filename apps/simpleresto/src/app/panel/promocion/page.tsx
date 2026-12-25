'use client';

import { useState } from 'react';
import { SimpleTabs } from '@simple/ui/layout';
import { CampaignsTab } from '@/components/customers/campaigns-tab';
import { CustomersFrame } from '@/components/customers/customers-frame';
import { CouponsTab, GiftCardsTab } from '@/components/customers/promotions-tabs';

type Tab = 'campaigns' | 'coupons' | 'gifts';
const TABS: Array<{ id: Tab; label: string; needs?: string }> = [
    { id: 'campaigns', label: 'Campañas' },
    { id: 'coupons', label: 'Cupones' },
    { id: 'gifts', label: 'Tarjetas de regalo', needs: 'settlement' },
];

export default function PromotionPage() {
    const [tab, setTab] = useState<Tab>('campaigns');
    return (
        <CustomersFrame title="Promoción">
            {(location, money) => (
                <>
                    <SimpleTabs className="mt-4" bleed={false} label="Secciones de promoción" value={tab} onChange={setTab} items={TABS.filter((item) => !item.needs || location.flags[item.needs])} />
                    {tab === 'campaigns' ? <CampaignsTab key={location.id} location={location} money={money} />
                        : tab === 'coupons' ? <CouponsTab key={location.id} location={location} money={money} />
                            : <GiftCardsTab key={location.id} location={location} money={money} />}
                </>
            )}
        </CustomersFrame>
    );
}

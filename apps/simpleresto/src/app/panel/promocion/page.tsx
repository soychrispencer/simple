'use client';

import { useState } from 'react';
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
                    <div className="-mx-1 mt-6 overflow-x-auto px-1 [scrollbar-width:none]"><div className="ro-segment" role="tablist" aria-label="Secciones de promoción">
                        {TABS.filter((item) => !item.needs || location.flags[item.needs]).map((item) => <button key={item.id} type="button" role="tab" className="whitespace-nowrap" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}
                    </div></div>
                    {tab === 'campaigns' ? <CampaignsTab key={location.id} location={location} money={money} />
                        : tab === 'coupons' ? <CouponsTab key={location.id} location={location} money={money} />
                            : <GiftCardsTab key={location.id} location={location} money={money} />}
                </>
            )}
        </CustomersFrame>
    );
}

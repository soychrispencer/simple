'use client';

import { useState } from 'react';
import { formatMoney, type CurrencyCode } from '@simple/utils';
import { PanelNotice, PanelPageFrame } from '@simple/ui/panel';
import { CampaignsTab } from '@/components/customers/campaigns-tab';
import { CustomersTab } from '@/components/customers/customers-tab';
import { CouponsTab, FeedbackTab, GiftCardsTab } from '@/components/customers/promotions-tabs';
import { useResto } from '@/components/resto-context';
import { RestoPageHeader } from '@/components/ui/resto-page-header';

type Tab = 'customers' | 'campaigns' | 'coupons' | 'gifts' | 'feedback';
const TABS: Array<{ id: Tab; label: string; needs?: string }> = [
    { id: 'customers', label: 'Clientes' },
    { id: 'campaigns', label: 'Campañas' },
    { id: 'coupons', label: 'Cupones' },
    { id: 'gifts', label: 'Tarjetas de regalo', needs: 'settlement' },
    { id: 'feedback', label: 'Opiniones' },
];

export default function CustomersPage() {
    const { activeLocation, can } = useResto();
    const [tab, setTab] = useState<Tab>('customers');
    if (!activeLocation) return null;
    const location = activeLocation;
    const money = (amountMinor: number) => formatMoney({ amountMinor, currency: location.currency as CurrencyCode });
    const header = <RestoPageHeader title="Clientes" />;
    if (!can('customers:manage')) return <PanelPageFrame>{header}<PanelNotice tone="neutral" className="mt-8">Solo el dueño ve la lista de clientes. Puedes buscarlos al cobrar.</PanelNotice></PanelPageFrame>;
    return (
        <PanelPageFrame>
            {header}
            <div className="mt-6 overflow-x-auto [scrollbar-width:none]"><div className="ro-segment" role="tablist" aria-label="Secciones de clientes">
                {TABS.filter((item) => !item.needs || location.flags[item.needs]).map((item) => <button key={item.id} type="button" role="tab" className="whitespace-nowrap" aria-selected={tab === item.id} onClick={() => setTab(item.id)}>{item.label}</button>)}
            </div></div>
            {tab === 'customers' ? <CustomersTab key={location.id} location={location} money={money} />
                : tab === 'campaigns' ? <CampaignsTab key={location.id} location={location} money={money} />
                : tab === 'coupons' ? <CouponsTab location={location} money={money} />
                    : tab === 'gifts' ? <GiftCardsTab location={location} money={money} />
                        : <FeedbackTab location={location} />}
        </PanelPageFrame>
    );
}

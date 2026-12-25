'use client';

import SubscriptionManager from '@/components/panel/subscription-manager';
import {
    PanelAccountShell,
    MARKETPLACE_ACCOUNT_SECTION_TABS,
    accountSubscriptionDescription,
} from '@simple/ui/panel';

export default function SuscripcionesPage() {
    return (
        <PanelAccountShell
            activeKey="plan"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            description={accountSubscriptionDescription('Simple Propiedades')}
        >
            <SubscriptionManager />
        </PanelAccountShell>
    );
}

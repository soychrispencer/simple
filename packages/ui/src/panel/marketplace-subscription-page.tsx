'use client';

import { useMemo } from 'react';
import { PLATFORM_LAUNCH_APP_LABELS, cancelSubscription, confirmCheckout, fetchSubscriptionCatalog, startSubscriptionCheckout } from '@simple/utils';
import { accountSubscriptionDescription } from './account-copy.js';
import { MARKETPLACE_ACCOUNT_SECTION_TABS, PanelAccountShell } from './account-shell.js';
import { SubscriptionManager, type SubscriptionManagerProps } from './subscription-manager.js';

/** Plan dentro de Configuración, en Autos y Propiedades. */
export function MarketplaceSubscriptionPage({ vertical }: { vertical: 'autos' | 'propiedades' }) {
    const actions = useMemo<Pick<SubscriptionManagerProps, 'fetchSubscriptionCatalog' | 'cancelSubscription' | 'startSubscriptionCheckout'>>(() => ({
        fetchSubscriptionCatalog: () => fetchSubscriptionCatalog(vertical),
        cancelSubscription: () => cancelSubscription(vertical),
        startSubscriptionCheckout: ({ returnUrl, planId }) => startSubscriptionCheckout(vertical, { returnUrl, planId }),
    }), [vertical]);

    return (
        <PanelAccountShell
            activeKey="plan"
            tabs={MARKETPLACE_ACCOUNT_SECTION_TABS}
            description={accountSubscriptionDescription(PLATFORM_LAUNCH_APP_LABELS[vertical])}
        >
            <SubscriptionManager marketplaceMode marketplaceVertical={vertical} confirmCheckout={confirmCheckout} {...actions} />
        </PanelAccountShell>
    );
}

'use client';

import { useCallback } from 'react';
import { SubscriptionManager } from '@simple/ui/panel';
import { activateAgendaTrial, cancelSubscription, fetchAgendaTrialStatus } from '@/lib/payments';
import { fetchAgendaProfile } from '@/lib/agenda-api';
import { confirmCheckout, fetchCurrentAccountContext, fetchSubscriptionCatalog, startSubscriptionCheckout } from '@simple/utils';
import { track } from '@/lib/analytics';

const fetchCatalog = () => fetchSubscriptionCatalog('agenda');

export default function AppSubscriptionManager() {
    const fetchCompanyBillingContext = useCallback(async () => {
        const [profile, accountContext] = await Promise.all([
            fetchAgendaProfile(),
            fetchCurrentAccountContext(),
        ]);
        if (accountContext?.account?.isPersonal === false) return { isCompany: true };
        if (!profile && !accountContext) return null;
        return { isCompany: profile?.accountKind === 'company' };
    }, []);

    return (
        <SubscriptionManager
            fetchSubscriptionCatalog={fetchCatalog}
            confirmCheckout={confirmCheckout}
            cancelSubscription={cancelSubscription}
            fetchAgendaTrialStatus={fetchAgendaTrialStatus}
            activateAgendaTrial={activateAgendaTrial}
            startSubscriptionCheckout={(input) => {
                track('subscription_checkout_started', { plan: input.planId, billing_cycle: input.billingCycle });
                return startSubscriptionCheckout('agenda', {
                    returnUrl: input.returnUrl,
                    planId: input.planId,
                    billingCycle: input.billingCycle,
                });
            }}
            subscriptionsPath="/panel/configuracion/plan"
            fetchCompanyBillingContext={fetchCompanyBillingContext}
            launchVertical="agenda"
            businessTeamHref="/panel/configuracion/equipo"
        />
    );
}

import { apiFetch, type SubscriptionCatalogResponse } from '@simple/utils';

export async function fetchSubscriptionCatalog(billingProfileType: 'provider' | 'musician' = 'provider'): Promise<SubscriptionCatalogResponse | null> {
    const { data } = await apiFetch<SubscriptionCatalogResponse>(`/api/subscriptions/catalog?vertical=serenatas&billingProfileType=${billingProfileType}`, { method: 'GET' });
    return data?.ok ? data : null;
}

export async function startSubscriptionCheckout(input: { planId: 'pro'; returnUrl: string; billingProfileType: 'provider' | 'musician' }): Promise<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string }> {
    const { data } = await apiFetch<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string }>('/api/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({
            kind: 'subscription',
            vertical: 'serenatas',
            billingProfileType: input.billingProfileType,
            returnUrl: input.returnUrl,
            subscription: { planId: input.planId },
        }),
    });
    return data ?? { ok: false, error: 'No pudimos iniciar el checkout.' };
}

export async function startSerenataCheckout(input: { serenataId: string; returnUrl: string }): Promise<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string }> {
    const { data } = await apiFetch<{ ok: boolean; orderId?: string; checkoutUrl?: string | null; error?: string }>('/api/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({
            kind: 'serenata_booking',
            vertical: 'serenatas',
            returnUrl: input.returnUrl,
            serenata: { serenataId: input.serenataId },
        }),
    });
    return data ?? { ok: false, error: 'No pudimos iniciar el pago.' };
}

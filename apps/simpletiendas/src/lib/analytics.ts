export type AnalyticsItem = {
    id: string;
    name: string;
    priceClp: number;
    quantity?: number;
    storeName?: string;
    category?: string;
};

declare global {
    interface Window {
        gtag?: (...args: unknown[]) => void;
        fbq?: (...args: unknown[]) => void;
    }
}

export const GA_MEASUREMENT_ID = (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? '').trim();
export const META_PIXEL_ID = (process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '').trim();

function hasWindow(): boolean {
    return typeof window !== 'undefined';
}

export function trackViewItem(item: AnalyticsItem): void {
    if (!hasWindow()) return;
    window.gtag?.('event', 'view_item', {
        currency: 'CLP',
        value: item.priceClp,
        items: [{
            item_id: item.id,
            item_name: item.name,
            price: item.priceClp,
            quantity: 1,
            item_brand: item.storeName,
            item_category: item.category,
        }],
    });
    window.fbq?.('track', 'ViewContent', {
        currency: 'CLP',
        value: item.priceClp,
        content_ids: [item.id],
        content_name: item.name,
        content_type: 'product',
    });
}

export function trackAddToCart(item: AnalyticsItem): void {
    if (!hasWindow()) return;
    const qty = Math.max(1, item.quantity ?? 1);
    const value = item.priceClp * qty;
    window.gtag?.('event', 'add_to_cart', {
        currency: 'CLP',
        value,
        items: [{
            item_id: item.id,
            item_name: item.name,
            price: item.priceClp,
            quantity: qty,
            item_brand: item.storeName,
            item_category: item.category,
        }],
    });
    window.fbq?.('track', 'AddToCart', {
        currency: 'CLP',
        value,
        content_ids: [item.id],
        content_name: item.name,
        content_type: 'product',
    });
}

export function trackBeginCheckout(input: { valueClp: number; storeName: string; items: AnalyticsItem[] }): void {
    if (!hasWindow()) return;
    window.gtag?.('event', 'begin_checkout', {
        currency: 'CLP',
        value: input.valueClp,
        items: input.items.map((it) => ({
            item_id: it.id,
            item_name: it.name,
            price: it.priceClp,
            quantity: Math.max(1, it.quantity ?? 1),
            item_brand: input.storeName,
        })),
    });
    window.fbq?.('track', 'InitiateCheckout', {
        currency: 'CLP',
        value: input.valueClp,
        num_items: input.items.reduce((sum, it) => sum + Math.max(1, it.quantity ?? 1), 0),
        content_ids: input.items.map((it) => it.id),
        content_type: 'product',
    });
}

export function trackPurchaseOnce(input: {
    orderId: string;
    orderNumber: string;
    valueClp: number;
    storeName: string;
    items: AnalyticsItem[];
}): void {
    if (!hasWindow()) return;
    const dedupeKey = `simpletiendas.tracked_purchase.${input.orderId}`;
    try {
        if (window.sessionStorage.getItem(dedupeKey) === '1') return;
        window.sessionStorage.setItem(dedupeKey, '1');
    } catch {
        // ignore sessionStorage errors
    }

    window.gtag?.('event', 'purchase', {
        transaction_id: input.orderNumber,
        currency: 'CLP',
        value: input.valueClp,
        affiliation: input.storeName,
        items: input.items.map((it) => ({
            item_id: it.id,
            item_name: it.name,
            price: it.priceClp,
            quantity: Math.max(1, it.quantity ?? 1),
            item_brand: input.storeName,
        })),
    });
    window.fbq?.('track', 'Purchase', {
        currency: 'CLP',
        value: input.valueClp,
        content_ids: input.items.map((it) => it.id),
        content_type: 'product',
    });
}

export function trackSellerLead(source: string): void {
    if (!hasWindow()) return;
    window.gtag?.('event', 'generate_lead', { lead_source: source });
    window.fbq?.('track', 'Lead', { content_name: source });
}

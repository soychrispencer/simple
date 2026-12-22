import type { CheckoutParams } from '@/components/public/checkout/use-checkout';

export type EventSearchParams = Record<string, string | string[] | undefined>;

export function readCheckoutParams(sp: EventSearchParams): CheckoutParams {
    const read = (...keys: string[]) => {
        for (const key of keys) {
            const value = sp[key];
            if (typeof value === 'string' && value.trim()) return value.trim();
        }
        return null;
    };
    return {
        code: read('code', 'invite'),
        promoter: read('ref', 'promoter'),
        referral: read('amigo'),
        accessPass: read('pase'),
        cart: read('carrito'),
    };
}

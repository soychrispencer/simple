import type { TiendaOrderStatus, TiendaPaymentMethod, TiendaProductCondition } from '@simple/types';
import { formatClp } from '@simple/utils';

export { formatClp };

export function conditionLabel(condition: TiendaProductCondition | string): string {
    if (condition === 'used') return 'Usado';
    if (condition === 'refurbished') return 'Reacondicionado';
    return 'Nuevo';
}

export function paymentMethodLabel(method: TiendaPaymentMethod | string): string {
    if (method === 'mercadopago') return 'Mercado Pago';
    if (method === 'bank_transfer') return 'Transferencia';
    if (method === 'cash_on_pickup') return 'Pago al retirar';
    return method;
}

export function orderStatusMeta(status: TiendaOrderStatus | string): {
    label: string;
    tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger';
    stepIndex: number;
} {
    switch (status) {
        case 'pending_payment':
            return { label: 'Falta el pago', tone: 'warning', stepIndex: 0 };
        case 'awaiting_transfer_review':
            return { label: 'Comprobante en revisión', tone: 'warning', stepIndex: 1 };
        case 'paid':
            return { label: 'Pagado', tone: 'info', stepIndex: 1 };
        case 'preparing':
            return { label: 'En preparación', tone: 'info', stepIndex: 2 };
        case 'shipped':
            return { label: 'Enviado', tone: 'info', stepIndex: 3 };
        case 'ready_for_pickup':
            return { label: 'Listo para retirar', tone: 'info', stepIndex: 3 };
        case 'delivered':
            return { label: 'Entregado', tone: 'success', stepIndex: 4 };
        case 'cancelled':
            return { label: 'Cancelado', tone: 'danger', stepIndex: -1 };
        case 'refunded':
            return { label: 'Reembolsado', tone: 'neutral', stepIndex: -1 };
        default:
            return { label: status, tone: 'neutral', stepIndex: 0 };
    }
}

/** Rebaja publicada, en porcentaje. Cero si no hay. */
export function discountPercent(priceClp: number, compareAtPriceClp?: number | null): number {
    if (!compareAtPriceClp || compareAtPriceClp <= priceClp) return 0;
    return Math.round(((compareAtPriceClp - priceClp) / compareAtPriceClp) * 100);
}

export function shippingRateFor(
    store: { regionId?: string | null; localRateClp?: number; nationalRateClp?: number },
    destinationRegionId: string,
): number {
    const sameRegion = !store.regionId || store.regionId === destinationRegionId;
    return sameRegion ? (store.localRateClp ?? 3490) : (store.nationalRateClp ?? 5490);
}

export function couponLabel(coupon: { discountType: 'percent' | 'fixed'; discountValue: number }): string {
    return coupon.discountType === 'percent' ? `${coupon.discountValue}% con cupón` : `${formatClp(coupon.discountValue)} con cupón`;
}

export function ratingLabel(store: { ratingAvg: number; ratingCount: number }): string | null {
    if (store.ratingCount <= 0) return null;
    return `nota ${store.ratingAvg.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

/** «24 dic», con el año solo si no es el actual. */
export function formatDay(value: string | Date): string {
    const date = new Date(value);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).replace('.', '');
}

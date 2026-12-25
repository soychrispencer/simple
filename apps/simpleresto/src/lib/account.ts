import type { GuestBill, RestoSplit } from './resto-api';

/** Lo que se necesita para dividir una cuenta; sirve un pedido del panel o la cuenta que ve el cliente. */
export type AccountOrder = Pick<GuestBill['orders'][number], 'id' | 'subtotalMinor' | 'deliveryFeeMinor' | 'totalMinor' | 'dueMinor'> & {
    items: Array<Pick<GuestBill['orders'][number]['items'][number], 'id' | 'name' | 'quantity' | 'paidQuantity' | 'unitPriceMinor' | 'modifiers'>>;
};

/** Un producto de la cuenta que todavía se puede cobrar por separado. */
export type AccountItem = { id: string; orderId: string; name: string; options: string[]; unitPriceMinor: number; left: number };

export const accountDue = (orders: AccountOrder[]): number => orders.reduce((sum, order) => sum + order.dueMinor, 0);

export function accountItems(orders: AccountOrder[]): AccountItem[] {
    return orders.flatMap((order) => order.items
        .map((item) => ({ id: item.id, orderId: order.id, name: item.name, options: item.modifiers.map((modifier) => modifier.option), unitPriceMinor: item.unitPriceMinor, left: item.quantity - item.paidQuantity }))
        .filter((item) => item.left > 0));
}

/**
 * Cuánto se va a cobrar, para mostrarlo antes de confirmar. Sigue las reglas del
 * servidor, que vuelve a calcularlo y rechaza el cobro si no coincide.
 */
export function previewCharge(orders: AccountOrder[], split: RestoSplit | null): number {
    const due = accountDue(orders);
    if (!split) return due;
    if (split.kind === 'people') return Math.ceil(due / split.parts);
    if (split.kind === 'amount') return split.amountMinor;
    const wanted = new Map(split.items.map((item) => [item.itemId, item.quantity]));
    return orders.reduce((sum, order) => {
        const gross = order.items.reduce((total, item) => total + item.unitPriceMinor * (wanted.get(item.id) ?? 0), 0);
        if (!order.items.some((item) => wanted.get(item.id))) return sum;
        const coversRest = order.items.every((item) => (wanted.get(item.id) ?? 0) >= item.quantity - item.paidQuantity);
        if (coversRest) return sum + order.dueMinor;
        const products = order.totalMinor - order.deliveryFeeMinor;
        return sum + (order.subtotalMinor > 0 ? Math.min(order.dueMinor, Math.round((gross * products) / order.subtotalMinor)) : 0);
    }, 0);
}

/** Porcentaje en enteros, redondeado a la unidad mínima. */
export const percentOf = (amountMinor: number, percent: number): number => Math.round((amountMinor * percent) / 100);

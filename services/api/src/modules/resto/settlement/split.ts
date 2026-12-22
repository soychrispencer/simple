import { DomainError } from '../../platform/domain/errors.js';
import type { SplitInput } from './schemas.js';

/** Un pedido de la cuenta, con lo que ya se pagó de él. */
export type AccountOrder = {
    id: string;
    number: number;
    subtotalMinor: number;
    deliveryFeeMinor: number;
    totalMinor: number;
    paidMinor: number;
    items: Array<{ id: string; name: string; quantity: number; paidQuantity: number; unitPriceMinor: number }>;
};

export type PaymentPlan = {
    amountMinor: number;
    /** Cuánto de este cobro va a cada pedido. */
    allocations: Array<{ orderId: string; amountMinor: number }>;
    /** Solo al dividir por productos. */
    items: Array<{ orderItemId: string; quantity: number }>;
};

export const dueOf = (order: { totalMinor: number; paidMinor: number }): number => Math.max(0, order.totalMinor - order.paidMinor);

/** Llena los pedidos en orden hasta completar el monto. */
function fill(orders: AccountOrder[], amountMinor: number): PaymentPlan['allocations'] {
    let left = amountMinor;
    const allocations: PaymentPlan['allocations'] = [];
    for (const order of orders) {
        const take = Math.min(left, dueOf(order));
        if (take <= 0) continue;
        allocations.push({ orderId: order.id, amountMinor: take });
        left -= take;
    }
    return allocations;
}

/**
 * Cuánto se cobra ahora y a qué pedidos se imputa. Todo en enteros:
 *  - sin división, lo que falta de la cuenta;
 *  - por personas, lo que falta dividido entre quienes faltan, hacia arriba: el
 *    último paga el resto y la suma siempre calza;
 *  - por productos, su parte del total ya con descuento. Quien se lleva los
 *    últimos productos de un pedido paga lo que falte de él, reparto incluido.
 */
export function planPayment(accountOrders: AccountOrder[], split: SplitInput | null): PaymentPlan {
    const orders = [...accountOrders].sort((a, b) => a.number - b.number);
    const dueMinor = orders.reduce((sum, order) => sum + dueOf(order), 0);
    if (dueMinor <= 0) throw new DomainError('validation', 'No hay nada que cobrar en estos pedidos.');

    if (!split) {
        return { amountMinor: dueMinor, allocations: orders.map((order) => ({ orderId: order.id, amountMinor: dueOf(order) })), items: [] };
    }
    if (split.kind === 'people') {
        const amountMinor = Math.ceil(dueMinor / split.parts);
        return { amountMinor, allocations: fill(orders, amountMinor), items: [] };
    }
    if (split.kind === 'amount') {
        if (split.amountMinor > dueMinor) {
            const message = 'El monto supera lo que falta pagar.';
            throw new DomainError('validation', message, { fieldErrors: { 'split.amountMinor': message } });
        }
        return { amountMinor: split.amountMinor, allocations: fill(orders, split.amountMinor), items: [] };
    }

    const wanted = new Map(split.items.map((item) => [item.itemId, item.quantity]));
    const allocations: PaymentPlan['allocations'] = [];
    const items: PaymentPlan['items'] = [];
    for (const order of orders) {
        let gross = 0;
        let coversRest = true;
        for (const item of order.items) {
            const quantity = wanted.get(item.id) ?? 0;
            const left = item.quantity - item.paidQuantity;
            if (quantity > left) {
                throw new DomainError('conflict', left <= 0 ? `${item.name} ya está pagado.` : `De ${item.name} solo queda ${left} por pagar.`, { reason: 'item_paid' });
            }
            if (quantity < left) coversRest = false;
            if (quantity === 0) continue;
            wanted.delete(item.id);
            gross += item.unitPriceMinor * quantity;
            items.push({ orderItemId: item.id, quantity });
        }
        if (gross === 0 && !order.items.some((item) => items.some((picked) => picked.orderItemId === item.id))) continue;
        const products = order.totalMinor - order.deliveryFeeMinor;
        const share = coversRest ? dueOf(order)
            : order.subtotalMinor > 0 ? Math.min(dueOf(order), Math.round((gross * products) / order.subtotalMinor)) : 0;
        if (share > 0) allocations.push({ orderId: order.id, amountMinor: share });
    }
    if (wanted.size > 0) throw new DomainError('not_found', 'Alguno de los productos no está en esta cuenta.');
    const amountMinor = allocations.reduce((sum, item) => sum + item.amountMinor, 0);
    if (amountMinor <= 0) throw new DomainError('validation', 'Lo que elegiste ya está cubierto.');
    return { amountMinor, allocations, items };
}

/** Reparte un descuento entre pedidos según lo que vale cada uno; la suma es exacta. */
export function spreadDiscount(subtotals: number[], discountMinor: number): number[] {
    const total = subtotals.reduce((sum, value) => sum + value, 0);
    if (total === 0) return subtotals.map(() => 0);
    let seen = 0;
    let given = 0;
    return subtotals.map((value) => {
        seen += value;
        const upTo = Math.round((discountMinor * seen) / total);
        const own = upTo - given;
        given = upTo;
        return own;
    });
}

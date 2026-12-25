import { describe, expect, it } from 'vitest';
import { planPayment, spreadDiscount, type AccountOrder } from './split.js';

const item = (id: string, quantity: number, unitPriceMinor: number, paidQuantity = 0) => ({ id, name: id, quantity, unitPriceMinor, paidQuantity });
function order(id: string, number: number, items: AccountOrder['items'], patch: Partial<AccountOrder> = {}): AccountOrder {
    const subtotalMinor = items.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0);
    return { id, number, items, subtotalMinor, deliveryFeeMinor: 0, totalMinor: subtotalMinor, paidMinor: 0, ...patch };
}

describe('dividir la cuenta', () => {
    const a = order('a', 1, [item('cafe', 2, 1500), item('torta', 1, 4000)]);
    const b = order('b', 2, [item('jugo', 1, 3000)]);

    it('sin división cobra lo que falta, incluido un pedido de cortesía', () => {
        const free = order('c', 3, [item('pan', 1, 1000)], { totalMinor: 0 });
        const plan = planPayment([b, { ...a, paidMinor: 1000 }, free], null);
        expect(plan.amountMinor).toBe(9000);
        expect(plan.allocations).toEqual([{ orderId: 'a', amountMinor: 6000 }, { orderId: 'b', amountMinor: 3000 }, { orderId: 'c', amountMinor: 0 }]);
    });

    it('entre personas la suma siempre calza', () => {
        let state = [a, b];
        const paid: number[] = [];
        for (const parts of [3, 2, 1]) {
            const plan = planPayment(state, { kind: 'people', parts });
            paid.push(plan.amountMinor);
            state = state.map((row) => ({ ...row, paidMinor: row.paidMinor + (plan.allocations.find((part) => part.orderId === row.id)?.amountMinor ?? 0) }));
        }
        expect(paid).toEqual([3334, 3333, 3333]);
    });

    it('por monto no deja cobrar de más', () => {
        expect(planPayment([a, b], { kind: 'amount', amountMinor: 8000 }).allocations).toEqual([{ orderId: 'a', amountMinor: 7000 }, { orderId: 'b', amountMinor: 1000 }]);
        expect(() => planPayment([a], { kind: 'amount', amountMinor: 7001 })).toThrow(/supera/);
    });

    it('por productos aplica el descuento y el último paga el resto exacto', () => {
        const discounted = { ...a, totalMinor: 6299 }; // 10,01 % menos
        const first = planPayment([discounted], { kind: 'items', items: [{ itemId: 'cafe', quantity: 1 }] });
        expect(first.amountMinor).toBe(1350);
        const rest = { ...discounted, paidMinor: 1350, items: [item('cafe', 2, 1500, 1), item('torta', 1, 4000)] };
        expect(planPayment([rest], { kind: 'items', items: [{ itemId: 'cafe', quantity: 1 }, { itemId: 'torta', quantity: 1 }] }).amountMinor).toBe(4949);
        expect(() => planPayment([rest], { kind: 'items', items: [{ itemId: 'cafe', quantity: 2 }] })).toThrow(/solo queda 1/);
        expect(() => planPayment([rest], { kind: 'items', items: [{ itemId: 'ajeno', quantity: 1 }] })).toThrow(/no está en esta cuenta/);
    });

    it('por productos nunca supera lo que falta si antes se pagó una parte por monto', () => {
        const plan = planPayment([{ ...a, paidMinor: 5000 }], { kind: 'items', items: [{ itemId: 'torta', quantity: 1 }] });
        expect(plan.amountMinor).toBe(2000);
    });

    it('reparte un descuento sin perder pesos', () => {
        expect(spreadDiscount([3333, 3333, 3334], 1000).reduce((sum, value) => sum + value, 0)).toBe(1000);
        expect(spreadDiscount([5000, 3000], 8000)).toEqual([5000, 3000]);
        expect(spreadDiscount([0, 0], 0)).toEqual([0, 0]);
    });
});

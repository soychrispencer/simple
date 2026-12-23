import { describe, expect, it } from 'vitest';
import { isNextCourse } from '../components/orders/order-place';
import { kitchenCard, kitchenTotals } from './kitchen';
import type { RestoOrder } from './resto-api';

const item = (name: string, quantity: number, prep: Record<string, string>) => ({ id: name, name, quantity, modifiers: [], note: null, prep });
const order = (patch: object) => ({ id: 'a', status: 'preparing', held: false, course: 1, table: { id: 't', name: 'Mesa 1' }, items: [], ...patch }) as unknown as RestoOrder;

describe('pantalla de cocina', () => {
    const mixed = order({ items: [item('Lomo', 2, { main: 'new' }), item('Schop', 1, { bar: 'done' }), item('Combo', 1, { main: 'done', bar: 'new' })] });

    it('cada estación ve solo lo suyo y en qué va', () => {
        expect(kitchenCard(mixed, 'main')).toMatchObject({ stage: 'preparing', items: [{ name: 'Lomo', state: 'new' }, { name: 'Combo', state: 'done' }] });
        expect(kitchenCard(mixed, 'frio')).toBeNull();
        expect(kitchenCard(mixed, null)?.items.map((entry) => entry.state)).toEqual(['new', 'done', 'doing']);
    });

    it('suma lo que falta preparar entre pedidos', () => {
        const cards = [kitchenCard(mixed, 'main')!, kitchenCard(order({ items: [item('Lomo', 3, { main: 'doing' })] }), 'main')!];
        expect(kitchenTotals(cards)).toMatchObject([{ name: 'Lomo', quantity: 5 }]);
    });

    it('toca marchar un tiempo cuando la mesa ya recibió lo anterior', () => {
        const second = order({ id: 'b', held: true, course: 2, status: 'received' });
        const third = order({ id: 'c', held: true, course: 3, status: 'received' });
        expect(isNextCourse(second, [order({ status: 'ready' }), second, third])).toBe(false);
        const served = [order({ status: 'served' }), second, third];
        expect([isNextCourse(second, served), isNextCourse(third, served)]).toEqual([true, false]);
    });
});

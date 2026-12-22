import { describe, expect, it } from 'vitest';
import { consumptionOf } from './consumption.js';
import { averageCost } from './service.js';
import { expectedUsage } from './shopping.js';
import { mergeEntries } from './stock.js';

describe('inventario: cálculos', () => {
    it('promedia el costo con lo que quedaba', () => {
        expect(averageCost(1000, 2, 1000, 4000)).toBe(3);
        expect(averageCost(0, null, 500, 1000)).toBe(2);
        // Una existencia negativa no abarata la compra; sin costo previo manda la compra.
        expect(averageCost(-300, 9, 500, 1000)).toBe(2);
        expect(averageCost(800, null, 500, 1000)).toBe(2);
    });

    it('suma la receta base y solo las opciones elegidas', () => {
        const groups = new Map([['p', [{ id: 'g', name: 'Extras', minSelect: 0, maxSelect: 2, options: [{ id: 'queso', name: 'Queso', priceDeltaMinor: 0 }, { id: 'palta', name: 'Palta', priceDeltaMinor: 0 }] }]]]);
        const recipes = [{ productId: 'p', optionId: null, ingredientId: 'pan', quantity: 1 }, { productId: 'p', optionId: 'queso', ingredientId: 'q', quantity: 30 }, { productId: 'p', optionId: 'palta', ingredientId: 'a', quantity: 50 }];
        const items = [{ productId: 'p', quantity: 2, modifiers: [{ group: 'Extras', option: 'Queso', priceDeltaMinor: 0 }] }, { productId: null, quantity: 1, modifiers: [] }];
        expect(consumptionOf(items, recipes, groups)).toEqual([{ ingredientId: 'pan', quantity: 2 }, { ingredientId: 'q', quantity: 60 }]);
        expect(mergeEntries([{ ingredientId: 'a', quantity: 0.1 }, { ingredientId: 'a', quantity: 0.2 }, { ingredientId: 'b', quantity: 0 }])).toEqual([{ ingredientId: 'a', quantity: 0.3 }]);
    });

    it('proyecta por promedio y, con historia, por día de la semana', () => {
        expect(expectedUsage(new Map(), '2026-12-22', '2026-12-22', 7)).toBe(0);
        expect(expectedUsage(new Map([['2026-12-20', 100], ['2026-12-21', 300]]), '2026-12-20', '2026-12-22', 7)).toBe(1400);
        // Solo se usa los viernes: comprar para lunes y martes no lo necesita.
        const fridays = new Map([['2026-12-04', 700], ['2026-12-11', 700], ['2026-12-18', 700]]);
        expect(expectedUsage(fridays, '2026-12-01', '2026-12-21', 2)).toBe(0);
        expect(expectedUsage(fridays, '2026-12-01', '2026-12-21', 7)).toBe(700);
    });
});

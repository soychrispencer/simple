import { describe, expect, it } from 'vitest';
import { scheduleActive } from '../shared/schedule.js';
import { effectivePrice } from './price-rules.js';
import { unitsByProduct } from './portions.js';

const rule = (kind: 'percent' | 'amount' | 'price', value: number) => ({ name: kind, kind, value, categoryIds: ['bar'], productIds: ['cafe'] });
const beer = { id: 'schop', categoryId: 'bar', amountMinor: 4000 };

describe('precios por horario', () => {
    it('gana la rebaja mayor y nunca sube el precio', () => {
        expect(effectivePrice([rule('percent', 25), rule('amount', 1500)], beer)).toEqual({ amountMinor: 2500, regularMinor: 4000, promo: 'amount' });
        expect(effectivePrice([rule('price', 9000)], beer)).toEqual({ amountMinor: 4000, regularMinor: null, promo: null });
        expect(effectivePrice([rule('amount', 9000)], beer).amountMinor).toBe(0);
        expect(effectivePrice([rule('percent', 50)], { id: 'pan', categoryId: null, amountMinor: 1000 }).promo).toBeNull();
    });

    it('el horario que pasa de medianoche pertenece al día en que empezó', () => {
        const late = { days: [5], from: '22:00', to: '02:00' };
        // 2026-12-18 es viernes; Santiago está en UTC-3.
        expect(scheduleActive(late, 'America/Santiago', new Date('2026-12-19T04:30:00Z'))).toBe(true);
        expect(scheduleActive(late, 'America/Santiago', new Date('2026-12-19T05:30:00Z'))).toBe(false);
        expect(scheduleActive(late, 'America/Santiago', new Date('2026-12-18T04:30:00Z'))).toBe(false);
        expect(scheduleActive(null, 'America/Santiago', new Date())).toBe(true);
    });

    it('cuenta las unidades que van dentro de un combo', () => {
        const units = unitsByProduct([{ productId: 'combo', quantity: 2, modifiers: [{ group: 'Bebida', option: 'Lata', priceDeltaMinor: 0, productId: 'lata' }] }, { productId: 'lata', quantity: 1, modifiers: [] }]);
        expect([...units]).toEqual([['combo', 2], ['lata', 3]]);
    });
});

import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseRappiOrder, verifyRappiSignature } from './rappi.js';
import { parseUberOrder, uberMinor, verifyUberEatsSignature } from './uber-eats.js';

/** Con los ejemplos de la documentación de cada app. */
describe('pedidos de apps de delivery', () => {
    it('Rappi: suma las opciones al precio y descuenta solo la parte del restaurante', () => {
        const order = parseRappiOrder({
            order_detail: {
                order_id: '392625', totals: { total_products: 204000, total_discounts: 173685, total_order: 204180 },
                discounts: [{ type: 'shipping', value: 7600, amount_by_rappi: 7600, amount_by_partner: 0 }, { type: 'offer_by_product', value: 100, amount_by_partner: 100 }],
                items: [
                    { sku: 'A', name: 'Chicken Salad', price: 28900, quantity: 3, subitems: [{ name: 'Burrata', price: 13500, quantity: 1 }] },
                    { sku: 'B', name: 'Seafood Salad', price: 34900, quantity: 2, subitems: [{ name: 'Vinagreta', price: 0, quantity: 1 }, { name: 'Ricotta', price: 3500, quantity: 1 }] },
                ],
            },
            customer: { first_name: 'Ana', last_name: 'Pérez' },
        }, 'CLP', '1000');
        expect(order.items.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0)).toBe(order.subtotalMinor);
        expect(order).toMatchObject({ subtotalMinor: 204000, discountMinor: 100, displayId: '392625', customerName: 'Ana P' });
        expect(() => parseRappiOrder({ order_detail: {} }, 'CLP', '1')).toThrow();
    });

    it('Uber Eats: precio con opciones y montos sin decimales según el texto', () => {
        const price = (unit: number, base = unit) => ({ unit_price: { amount: unit, currency_code: 'USD' }, base_unit_price: { amount: base, currency_code: 'USD' } });
        const order = parseUberOrder({
            id: 'o1', display_id: 'C6421', current_state: 'CREATED', store: { id: 's1' }, eater: { first_name: 'Beto' }, placed_at: '2026-12-22T12:00:00Z',
            cart: { items: [{ title: 'Muffin', quantity: 2, price: price(350, 300), selected_modifier_groups: [{ title: 'Relleno', selected_items: [{ title: 'Chocolate', price: price(50) }] }] }, { title: 'Donut', quantity: 1, price: price(250, 400) }] },
            payment: { charges: { sub_total: { amount: 950, currency_code: 'USD' } } },
        });
        expect(order.items[0]).toMatchObject({ basePriceMinor: 300, unitPriceMinor: 350, modifiers: [{ group: 'Relleno', option: 'Chocolate', priceDeltaMinor: 50 }] });
        expect(order.items[1].basePriceMinor).toBeLessThanOrEqual(order.items[1].unitPriceMinor);
        expect(uberMinor({ amount: 599000, formatted_amount: 'CLP 5,990' }, 'CLP')).toBe(5990);
        expect(uberMinor({ amount: 599000, formatted_amount: '$5.990,00' }, 'CLP')).toBe(5990);
        expect(uberMinor({ amount: 5990, formatted_amount: '$5.990' }, 'CLP')).toBe(5990);
        expect(uberMinor({ amount: 599000 }, 'CLP')).toBe(5990);
    });

    it('comprueba las firmas', () => {
        const body = '{"a":1}';
        const uber = createHmac('sha256', 's').update(body).digest('hex');
        expect(verifyUberEatsSignature(body, uber, 's')).toBe(true);
        expect(verifyUberEatsSignature(`${body} `, uber, 's')).toBe(false);
        expect(verifyUberEatsSignature(body, undefined, 's')).toBe(false);
        const rappi = createHmac('sha256', 's').update(`123.${body}`).digest('hex');
        expect(verifyRappiSignature(body, `t=123,sign=${rappi}`, 's')).toBe(true);
        expect(verifyRappiSignature(body, `t=124,sign=${rappi}`, 's')).toBe(false);
        expect(verifyRappiSignature(body, undefined, 's')).toBe(false);
    });
});

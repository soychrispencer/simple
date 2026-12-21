import { describe, expect, it } from 'vitest';
import { computeTotals, priceLine } from './pricing.js';

const groups = [
    { id: 'g-milk', name: 'Leche', minSelect: 1, maxSelect: 1, options: [
        { id: 'o-whole', name: 'Entera', priceDeltaMinor: 0 },
        { id: 'o-oat', name: 'Avena', priceDeltaMinor: 600 },
    ] },
    { id: 'g-extra', name: 'Extras', minSelect: 0, maxSelect: 2, options: [
        { id: 'o-shot', name: 'Shot', priceDeltaMinor: 800 },
        { id: 'o-syrup', name: 'Jarabe', priceDeltaMinor: 500 },
        { id: 'o-cream', name: 'Crema', priceDeltaMinor: 400 },
    ] },
];

const base = { itemIndex: 0, productName: 'Latte', basePriceMinor: 3500, quantity: 2, groups };

describe('priceLine', () => {
    it('suma extras al precio del local y multiplica por cantidad', () => {
        const line = priceLine({ ...base, optionIds: ['o-shot', 'o-oat'] });
        expect(line.unitPriceMinor).toBe(3500 + 600 + 800);
        expect(line.lineTotalMinor).toBe(4900 * 2);
        // Orden de la carta, no el del cliente.
        expect(line.modifiers.map((item) => item.option)).toEqual(['Avena', 'Shot']);
    });

    it('exige los grupos obligatorios y respeta el máximo', () => {
        expect(() => priceLine({ ...base, optionIds: [] })).toThrow(/Elige leche/);
        expect(() => priceLine({ ...base, optionIds: ['o-whole', 'o-oat'] })).toThrow(/hasta 1/);
        expect(() => priceLine({ ...base, optionIds: ['o-whole', 'o-shot', 'o-syrup', 'o-cream'] })).toThrow(/hasta 2/);
    });

    it('rechaza opciones repetidas o de otro producto', () => {
        expect(() => priceLine({ ...base, optionIds: ['o-whole', 'o-whole'] })).toThrow(/repetida/);
        expect(() => priceLine({ ...base, optionIds: ['o-whole', 'otra'] })).toThrow(/ya no está disponible/);
    });
});

describe('computeTotals', () => {
    it('desglosa el IVA incluido sin cambiar el total', () => {
        expect(computeTotals(11_900, 1900, true)).toEqual({ subtotalMinor: 11_900, taxMinor: 1900, totalMinor: 11_900 });
    });

    it('suma el impuesto cuando los precios no lo incluyen', () => {
        expect(computeTotals(10_000, 1900, false)).toEqual({ subtotalMinor: 10_000, taxMinor: 1900, totalMinor: 11_900 });
    });
});

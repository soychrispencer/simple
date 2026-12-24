import { describe, expect, it } from 'vitest';
import { parseNumberFromString } from './helpers.js';

describe('parseNumberFromString', () => {
    it.each([
        ['$15.000.000', 15000000],
        ['UF 4.200,5', 4200.5],
        ['45.000 km', 45000],
        ['100 m2', 100],
        ['80,5 m2', 80.5],
        ['80.5', 80.5],
        ['12500000', 12500000],
        [3, 3],
        ['', null],
        ['A convenir', null],
        [null, null],
    ])('lee %s como %s', (value, expected) => {
        expect(parseNumberFromString(value)).toBe(expected);
    });
});

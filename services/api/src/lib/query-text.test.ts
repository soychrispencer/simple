import { describe, expect, it } from 'vitest';
import { likeContains } from './like-pattern.js';
import { parseLimit, parsePosition } from './query-params.js';

describe('likeContains', () => {
    it('busca los comodines como texto normal', () => {
        expect(likeContains('casa')).toBe('%casa%');
        expect(likeContains('50%_\\')).toBe('%50\\%\\_\\\\%');
    });
});

describe('números de la URL', () => {
    it('nunca entrega algo que no sea un entero válido', () => {
        expect(parsePosition('abc')).toBe(0);
        expect(parsePosition('-5')).toBe(0);
        expect(parsePosition('12.9')).toBe(12);
        expect(parsePosition('Infinity', 1)).toBe(1);
        expect(parsePosition(undefined, 1)).toBe(1);
        expect(parseLimit('abc', 24, 48)).toBe(24);
        expect(parseLimit('999', 24, 48)).toBe(48);
    });
});

import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone.js';

describe('normalizePhone', () => {
    it.each([
        ['9 1234 5678', 'CL', '+56912345678'],
        ['+56 9 1234 5678', 'CL', '+56912345678'],
        ['56912345678', 'CL', '+56912345678'],
        ['0056912345678', 'CL', '+56912345678'],
        ['099 123 456', 'UY', '+59899123456'],
        ['(555) 555-5555', 'US', '+15555555555'],
        ['+34 612 345 678', 'CL', '+34612345678'],
    ])('%s en %s', (raw, country, expected) => expect(normalizePhone(raw, country)).toBe(expected));

    it.each([['12345', 'CL'], ['+569123', 'CL'], ['hola', 'CL'], ['912345678912345678', 'CL']])('rechaza %s', (raw, country) =>
        expect(normalizePhone(raw, country)).toBeNull());
});

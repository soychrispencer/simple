import { describe, expect, it } from 'vitest';
import { isValidPhoneForMode, normalizePhoneInput } from './phone-input';

describe('teléfono de contacto', () => {
    it('acepta las formas habituales de escribir un celular chileno', () => {
        for (const value of ['+56 9 1234 5678', '56912345678', '9 1234 5678']) {
            expect(normalizePhoneInput(value, 'cl')).toBe('+56912345678');
        }
        expect(isValidPhoneForMode('+56912345678', 'cl')).toBe(true);
    });

    it('rechaza números incompletos y permite dejarlo vacío', () => {
        expect(isValidPhoneForMode(normalizePhoneInput('1234', 'cl'), 'cl')).toBe(false);
        expect(isValidPhoneForMode(normalizePhoneInput('', 'cl'), 'cl')).toBe(true);
    });
});

import { describe, expect, it } from 'vitest';
import { parseClientAdvancePayment, phoneKey, resolveClientAdvancePayment } from './client-advance-payment.js';

const booking = { email: 'Ana@Correo.cl', phone: '+56 9 1234 5678' };

describe('pago anticipado por paciente', () => {
    it('sin ficha usa la regla general', () => {
        expect(resolveClientAdvancePayment(true, [], booking)).toBe(true);
        expect(resolveClientAdvancePayment(false, [], booking)).toBe(false);
    });

    it('«no pedir» exige el mismo correo y teléfono de la ficha', () => {
        const client = { email: 'ana@correo.cl', phone: '912345678', advancePayment: 'exempt' };
        expect(resolveClientAdvancePayment(true, [client], booking)).toBe(false);
        expect(resolveClientAdvancePayment(true, [client], { email: 'ana@correo.cl', phone: '987654321' })).toBe(true);
        expect(resolveClientAdvancePayment(true, [client], { email: 'ana@correo.cl', phone: null })).toBe(true);
    });

    it('«siempre pedir» basta con que coincida el correo o el teléfono', () => {
        const client = { email: 'otra@correo.cl', phone: '912345678', advancePayment: 'required' };
        expect(resolveClientAdvancePayment(false, [client], booking)).toBe(true);
    });

    it('normaliza teléfonos y valida la opción', () => {
        expect(phoneKey('+56 9 1234 5678')).toBe('912345678');
        expect(phoneKey('123')).toBe('');
        expect(parseClientAdvancePayment('exempt')).toBe('exempt');
        expect(parseClientAdvancePayment('')).toBeNull();
        expect(parseClientAdvancePayment('otro')).toBeUndefined();
    });
});

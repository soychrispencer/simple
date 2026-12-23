import { describe, expect, it } from 'vitest';
import { decideTiendaUnpaidOrder, isTiendaMpConnected, shouldRefreshTiendaMpToken } from './utils.js';

const HOUR = 3_600_000;
const now = new Date('2026-12-22T12:00:00Z');
const connection = (days: number, refresh: string | null = 'r') => ({
    mpAccessToken: 'a',
    mpRefreshToken: refresh,
    mpTokenExpiresAt: new Date(now.getTime() + days * 24 * HOUR),
});

describe('plazos de pago de SimpleTiendas', () => {
    it('espera el plazo del enlace más un margen', () => {
        expect(decideTiendaUnpaidOrder({ ageMs: HOUR, paymentStatuses: [] })).toBe('wait');
        expect(decideTiendaUnpaidOrder({ ageMs: 1.3 * HOUR, paymentStatuses: [] })).toBe('expire');
        expect(decideTiendaUnpaidOrder({ ageMs: 1.3 * HOUR, paymentStatuses: ['rejected'] })).toBe('expire');
    });

    it('no cancela a ciegas ni con un pago en proceso, pero tampoco retiene para siempre', () => {
        expect(decideTiendaUnpaidOrder({ ageMs: 2 * HOUR, paymentStatuses: null })).toBe('wait');
        expect(decideTiendaUnpaidOrder({ ageMs: 25 * HOUR, paymentStatuses: null })).toBe('expire');
        expect(decideTiendaUnpaidOrder({ ageMs: 25 * HOUR, paymentStatuses: ['pending'] })).toBe('wait');
        expect(decideTiendaUnpaidOrder({ ageMs: 73 * HOUR, paymentStatuses: ['pending'] })).toBe('expire');
    });

    it('renueva la conexión con 30 días de anticipación y detecta la vencida', () => {
        expect(shouldRefreshTiendaMpToken(connection(31), now)).toBe(false);
        expect(shouldRefreshTiendaMpToken(connection(29), now)).toBe(true);
        expect(shouldRefreshTiendaMpToken(connection(29, null), now)).toBe(false);
        expect(isTiendaMpConnected(connection(1), now)).toBe(true);
        expect(isTiendaMpConnected(connection(-1), now)).toBe(false);
    });
});

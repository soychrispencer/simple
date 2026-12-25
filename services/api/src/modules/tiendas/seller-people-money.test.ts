import { describe, expect, it } from 'vitest';
import { tiendaFinanceRange } from './seller-people-money.js';

describe('períodos de Finanzas en hora de Chile', () => {
    // 1 de enero a la 01:00 en Chile; en hora universal ya son las 04:00.
    const newYear = new Date('2027-01-01T04:00:00Z');

    it('el mes y el año parten a la medianoche de Chile', () => {
        expect(tiendaFinanceRange('month', newYear)).toEqual({ from: new Date('2027-01-01T03:00:00Z'), to: null });
        expect(tiendaFinanceRange('year', newYear)).toEqual({ from: new Date('2027-01-01T03:00:00Z'), to: null });
    });

    it('el mes pasado termina justo donde empieza este', () => {
        expect(tiendaFinanceRange('last_month', newYear)).toEqual({ from: new Date('2026-12-01T03:00:00Z'), to: new Date('2027-01-01T03:00:00Z') });
    });

    it('la última noche del año todavía es diciembre en Chile', () => {
        expect(tiendaFinanceRange('month', new Date('2027-01-01T02:30:00Z')).from).toEqual(new Date('2026-12-01T03:00:00Z'));
    });

    it('«Todo» no tiene límites', () => {
        expect(tiendaFinanceRange('all', newYear)).toEqual({ from: null, to: null });
    });
});

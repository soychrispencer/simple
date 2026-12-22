import { describe, expect, it } from 'vitest';
import { normalizeSessionDates, sessionStarts } from './group-sessions.js';

const tz = 'America/Santiago';
const from = new Date('2027-01-01T00:00:00Z');
const to = new Date('2027-02-01T00:00:00Z');
const local = (date: Date) => date.toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16);

describe('fechas de sesión grupal', () => {
    it('ordena, quita repetidas y rechaza fechas inválidas', () => {
        expect(normalizeSessionDates(['2027-01-20T18:00', '2027-01-10T09:30', '2027-01-20T18:00']))
            .toEqual(['2027-01-10T09:30', '2027-01-20T18:00']);
        expect(normalizeSessionDates(['2027-02-30T10:00'])).toBeNull();
        expect(normalizeSessionDates(['mañana'])).toBeNull();
        expect(normalizeSessionDates('2027-01-10T09:30')).toBeNull();
    });

    it('sin repetición solo ofrece las fechas del rango', () => {
        const starts = sessionStarts({ sessionDates: ['2026-12-20T18:00', '2027-01-12T18:00', '2027-03-01T18:00'] }, tz, from, to);
        expect(starts.map(local)).toEqual(['2027-01-12 18:00']);
    });

    it('cada semana mantiene día y hora aunque la primera fecha ya haya pasado', () => {
        const starts = sessionStarts({ sessionDates: ['2026-03-04T19:00'], sessionRepeatWeekly: true }, tz, from, to);
        expect(starts.map(local)).toEqual(['2027-01-06 19:00', '2027-01-13 19:00', '2027-01-20 19:00', '2027-01-27 19:00']);
    });

    it('usa la fecha antigua si no hay lista y no ofrece sesiones canceladas', () => {
        const startsAt = new Date('2027-01-15T21:00:00Z');
        expect(sessionStarts({ startsAt }, tz, from, to)).toEqual([startsAt]);
        expect(sessionStarts({ startsAt, sessionStatus: 'cancelled' }, tz, from, to)).toEqual([]);
    });
});

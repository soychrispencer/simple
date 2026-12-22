import { describe, expect, it } from 'vitest';
import { openingHoursSchema, openingStatus, type OpeningPeriod } from './hours.js';

const TZ = 'America/Santiago';
/** 2026-12-21 es lunes; en diciembre Santiago está en UTC-3. */
const at = (day: number, time: string) => new Date(`2026-12-${20 + day}T${time}:00-03:00`);
const bar: OpeningPeriod[] = [
    { day: 1, opens: '12:00', closes: '16:00' },
    { day: 5, opens: '19:00', closes: '02:00' },
    { day: 7, opens: '20:00', closes: '01:00' },
];

describe('horarios del local', () => {
    it('sabe si está abierto y a qué hora cierra, en la hora del local', () => {
        expect(openingStatus(bar, TZ, at(1, '12:00'))).toMatchObject({ open: true, closesAt: '16:00' });
        expect(openingStatus(bar, TZ, at(1, '16:00'))).toMatchObject({ open: false, opensAt: { day: 5, time: '19:00', daysAhead: 4 } });
        expect(openingStatus(bar, TZ, at(1, '11:59')).opensAt).toEqual({ day: 1, time: '12:00', daysAhead: 0 });
    });

    it('respeta los turnos que cierran después de medianoche', () => {
        expect(openingStatus(bar, TZ, at(6, '01:30'))).toMatchObject({ open: true, closesAt: '02:00' });
        expect(openingStatus(bar, TZ, at(6, '02:00')).open).toBe(false);
        // Domingo que cierra el lunes: la semana da la vuelta.
        expect(openingStatus(bar, TZ, at(1, '00:30'))).toMatchObject({ open: true, closesAt: '01:00' });
        expect(openingStatus(bar, TZ, at(6, '10:00')).opensAt).toEqual({ day: 7, time: '20:00', daysAhead: 1 });
    });

    it('un local que no cierra nunca no anuncia hora de cierre', () => {
        const always = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, opens: '00:00', closes: '00:00' }));
        expect(openingHoursSchema.safeParse(always).success).toBe(true);
        expect(openingStatus(always, TZ, at(3, '04:00'))).toEqual({ open: true, closesAt: null, opensAt: null });
    });

    it('rechaza horas inválidas y turnos cruzados, y ordena los demás', () => {
        const parse = (periods: unknown) => openingHoursSchema.safeParse(periods);
        expect(parse([]).success).toBe(false);
        expect(parse([{ day: 1, opens: '9:00', closes: '18:00' }]).success).toBe(false);
        expect(parse([{ day: 8, opens: '09:00', closes: '18:00' }]).success).toBe(false);
        expect(parse([{ day: 1, opens: '09:00', closes: '14:00' }, { day: 1, opens: '13:00', closes: '18:00' }]).success).toBe(false);
        expect(parse([{ day: 7, opens: '20:00', closes: '02:00' }, { day: 1, opens: '01:00', closes: '05:00' }]).success).toBe(false);
        expect(parse([{ day: 2, opens: '09:00', closes: '14:00' }, { day: 1, opens: '19:00', closes: '23:00' }]).data?.map((period) => period.day)).toEqual([1, 2]);
    });
});

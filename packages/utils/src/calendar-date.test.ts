import { describe, expect, it } from 'vitest';
import { addDaysToKey, dateKey, dayStart, monthStart, zonedDayStart, zonedParts } from './calendar-date.js';
import { serializeJsonLd } from './json-ld.js';
import { slugify } from './slug.js';

const TZ = 'America/Santiago';

describe('calendar-date', () => {
    it('de noche en Chile sigue siendo hoy', () => {
        const night = new Date('2026-12-24T01:30:00Z'); // 23 de diciembre, 22:30
        expect(dateKey(night, TZ)).toBe('2026-12-23');
        expect(zonedParts(night, TZ)).toMatchObject({ day: 23, hour: 22, minute: 30, weekday: 3 });
    });

    it('usa Chile si la zona no es válida', () => {
        expect(dateKey(new Date('2026-12-24T01:30:00Z'), 'No/Existe')).toBe('2026-12-23');
    });

    it('suma días entre meses', () => {
        expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
        expect(addDaysToKey('nada', 1)).toBe('');
    });

    it('encuentra el inicio del día en invierno, verano y cuando no hay medianoche', () => {
        expect(dayStart('2026-07-01', TZ).toISOString()).toBe('2026-07-01T04:00:00.000Z');
        expect(zonedDayStart(2026, 13, 1, TZ).toISOString()).toBe('2027-01-01T03:00:00.000Z');
        // 6 de septiembre de 2026: el reloj pasa de las 00:00 a la 01:00.
        expect(dayStart('2026-09-06', TZ).toISOString()).toBe('2026-09-06T04:00:00.000Z');
    });

    it('el mes empieza a medianoche local', () => {
        const lastNight = new Date('2026-12-01T01:00:00Z'); // 30 de noviembre, 22:00
        expect(monthStart(lastNight, TZ).toISOString()).toBe('2026-11-01T03:00:00.000Z');
        expect(monthStart(lastNight, TZ, 1).toISOString()).toBe('2026-12-01T03:00:00.000Z');
    });
});

describe('serializeJsonLd', () => {
    it('no deja cerrar la etiqueta script', () => {
        const data = { name: '</script><script>alert(1)</script>' };
        expect(serializeJsonLd(data)).not.toContain('<');
        expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
    });
});

describe('slugify', () => {
    it('conserva las letras con tilde y la eñe', () => {
        expect(slugify('  Ñuñoa: Casa & Jardín  ')).toBe('nunoa-casa-jardin');
    });
});

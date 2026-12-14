import { describe, expect, it } from 'vitest';
import { applyMinNotice, parseMinNoticeHours } from './min-notice.js';

const now = Date.parse('2026-12-15T02:00:00Z');
const slots = [{ startsAt: '2026-12-15T08:00:00Z' }, { startsAt: '2026-12-15T14:00:00Z' }];

describe('anticipación mínima', () => {
    it('sin mínimo deja todas las horas', () => {
        expect(applyMinNotice(slots, 0, now)).toEqual(slots);
    });
    it('con 12 horas no se puede tomar la hora de la mañana desde la madrugada', () => {
        expect(applyMinNotice(slots, 12, now)).toEqual([slots[1]]);
    });
    it('solo acepta horas enteras entre 0 y 168', () => {
        expect(parseMinNoticeHours(12)).toBe(12);
        for (const value of [-1, 1.5, 169, '12', null]) expect(parseMinNoticeHours(value)).toBeNull();
    });
});

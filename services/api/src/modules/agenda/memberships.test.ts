import { describe, expect, it } from 'vitest';
import { addOneMonth, membershipPeriodLabel, pendingMembershipPeriods } from './memberships.js';

describe('membresías mensuales', () => {
    it('suma un mes respetando fin de mes', () => {
        expect(addOneMonth(new Date('2026-01-31T15:00:00Z')).toISOString()).toBe('2026-02-28T15:00:00.000Z');
        expect(addOneMonth(new Date('2026-12-06T12:00:00Z')).toISOString()).toBe('2027-01-06T12:00:00.000Z');
    });

    it('no renueva antes de tiempo', () => {
        const result = pendingMembershipPeriods(new Date('2026-12-10T12:00:00Z'), new Date('2026-12-06T12:00:00Z'));
        expect(result.periods).toHaveLength(0);
        expect(result.nextRenewsAt.toISOString()).toBe('2026-12-10T12:00:00.000Z');
    });

    it('pone al día meses atrasados con un tope de 3 cobros', () => {
        const result = pendingMembershipPeriods(new Date('2026-06-01T12:00:00Z'), new Date('2026-12-06T12:00:00Z'));
        expect(result.periods.map((d) => d.toISOString().slice(0, 7))).toEqual(['2026-10', '2026-11', '2026-12']);
        expect(result.nextRenewsAt.toISOString()).toBe('2027-01-01T12:00:00.000Z');
    });

    it('nombra el mes en español', () => {
        expect(membershipPeriodLabel(new Date('2026-12-06T12:00:00Z'))).toBe('diciembre de 2026');
    });
});

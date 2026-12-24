import { describe, expect, it } from 'vitest';
import { zonedDayStart, zonedParts } from '@simple/utils';
import { monthRange, parseMonthGoalPatch, weekRanges, weeklySummaryHasActivity, type WeeklySummary } from './month-goal.js';
import { weeklySummaryLines } from '../../lib/agenda-weekly-summary-email.js';

const TZ = 'America/Santiago';
const proProfile = { plan: 'pro', planExpiresAt: null } as any;
const freeProfile = { plan: 'free', planExpiresAt: null } as any;

describe('month-goal', () => {
    it('calcula la medianoche local, también con horario de verano', () => {
        // Diciembre: Chile continental en UTC-3.
        expect(zonedDayStart(2026, 12, 1, TZ).toISOString()).toBe('2026-12-01T03:00:00.000Z');
        // Julio: UTC-4.
        expect(zonedDayStart(2026, 7, 1, TZ).toISOString()).toBe('2026-07-01T04:00:00.000Z');
        // Mes 13 = enero del año siguiente.
        expect(zonedDayStart(2026, 13, 1, TZ).toISOString()).toBe('2027-01-01T03:00:00.000Z');
    });

    it('usa el mes y la semana de la hora local', () => {
        // 1 de diciembre 01:00 UTC = 30 de noviembre 22:00 en Santiago.
        const now = new Date('2026-12-01T01:00:00.000Z');
        expect(zonedParts(now, TZ)).toMatchObject({ year: 2026, month: 11, day: 30, weekday: 1 });
        const month = monthRange(now, TZ);
        expect(month.start.toISOString()).toBe('2026-11-01T03:00:00.000Z');
        expect(month.daysInMonth).toBe(30);
        const week = weekRanges(new Date('2026-12-07T12:00:00.000Z'), TZ); // lunes 7
        expect(weekRanges(new Date('2026-12-09T12:00:00.000Z'), TZ).lastWeekStart.toISOString()).toBe('2026-12-02T03:00:00.000Z');
        expect(week.thisWeekStart.toISOString()).toBe('2026-12-07T03:00:00.000Z');
        expect(week.lastWeekStart.toISOString()).toBe('2026-11-30T03:00:00.000Z');
        expect(week.thisWeekEnd.toISOString()).toBe('2026-12-14T03:00:00.000Z');
    });

    it('valida la meta y el resumen', () => {
        expect(parseMonthGoalPatch({ monthlyGoal: { kind: 'revenue', target: 1_500_000 } }, proProfile).updates)
            .toEqual({ monthlyGoalKind: 'revenue', monthlyGoalTarget: 1_500_000 });
        expect(parseMonthGoalPatch({ monthlyGoal: null, weeklySummaryEnabled: false }, proProfile).updates)
            .toEqual({ weeklySummaryEnabled: false, monthlyGoalKind: null, monthlyGoalTarget: null });
        expect(parseMonthGoalPatch({ monthlyGoal: { kind: 'revenue', target: 100 } }, freeProfile).error).toMatch(/Pro/);
        expect(parseMonthGoalPatch({ monthlyGoal: { kind: 'appointments', target: 40 } }, freeProfile).updates.monthlyGoalTarget).toBe(40);
        expect(parseMonthGoalPatch({ monthlyGoal: { kind: 'appointments', target: 2.5 } }, proProfile).error).toBeTruthy();
        expect(parseMonthGoalPatch({ monthlyGoal: { kind: 'visitas', target: 5 } }, proProfile).error).toBeTruthy();
        expect(parseMonthGoalPatch({ weeklySummaryEnabled: 'si' }, proProfile).error).toBeTruthy();
        expect(parseMonthGoalPatch({}, proProfile).updates).toEqual({});
    });

    it('arma las líneas del resumen y omite cuentas sin movimiento', () => {
        const summary: WeeklySummary = {
            weekStart: '2026-11-30T03:00:00.000Z', weekEnd: '2026-12-07T02:59:59.999Z',
            attended: 12, noShows: 1, cancelled: 2, newClients: 3, revenue: 420_000,
            reviews: { count: 2, average: 9.5 }, upcoming: 10, toConfirm: 2,
            goal: { kind: 'revenue', target: 1_000_000, locked: false, current: 420_000, scheduled: 300_000, day: 7, daysInMonth: 31 },
        };
        const lines = weeklySummaryLines(summary);
        expect(lines.lastWeek.find(([label]) => label === 'Cobrado')?.[1]).toContain('420.000');
        expect(lines.thisWeek).toEqual([['Citas agendadas', '10'], ['Por confirmar', '2']]);
        expect(lines.goal).toContain('42 %');
        expect(lines.goal).toContain('720.000');
        expect(lines.goal).toContain('24 días');
        expect(weeklySummaryLines({ ...summary, revenue: null }).lastWeek.some(([label]) => label === 'Cobrado')).toBe(false);
        expect(weeklySummaryHasActivity(summary)).toBe(true);
        expect(weeklySummaryHasActivity({ ...summary, attended: 0, noShows: 0, cancelled: 0, newClients: 0, revenue: 0, reviews: { count: 0, average: null }, upcoming: 0, toConfirm: 0 })).toBe(false);
    });
});

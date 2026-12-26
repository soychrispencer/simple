import { describe, expect, it } from 'vitest';
import { buildInsights, comparedTo, inInsightRange, insightColumns, insightRanges, insightRanking } from './insights.js';

const TZ = 'America/Santiago';
const now = new Date('2026-12-10T15:00:00.000Z');

describe('períodos de las estadísticas', () => {
    it('compara el mes en curso con los mismos días del anterior', () => {
        const { current, previous, buckets } = insightRanges('month', now, TZ);
        expect(current.start.toISOString()).toBe('2026-12-01T03:00:00.000Z');
        expect(current.end.toISOString()).toBe('2026-12-11T03:00:00.000Z');
        expect(previous.start.toISOString()).toBe('2026-11-01T03:00:00.000Z');
        expect(previous.end.toISOString()).toBe('2026-11-11T03:00:00.000Z');
        expect(buckets.map((row) => row.label)).toEqual(['1–7', '8–14', '15–21', '22–28', '29–31']);
        expect(buckets.findIndex((row) => row.current)).toBe(1);
        // 31 de marzo contra todo febrero.
        expect(insightRanges('month', new Date('2026-03-31T15:00:00Z'), TZ).previous.end.toISOString()).toBe('2026-03-01T03:00:00.000Z');
    });

    it('un mes cerrado se compara completo y los períodos largos van por mes', () => {
        const last = insightRanges('last_month', now, TZ);
        expect(last.current.end.toISOString()).toBe('2026-12-01T03:00:00.000Z');
        expect(last.previous.end).toEqual(last.current.start);
        expect(last.buckets.some((row) => row.current)).toBe(false);
        expect(insightRanges('quarter', now, TZ).buckets.map((row) => row.label)).toEqual(['oct', 'nov', 'dic']);
        const year = insightRanges('year', now, TZ);
        expect(year.buckets).toHaveLength(12);
        expect(year.previous.start.toISOString()).toBe('2025-01-01T03:00:00.000Z');
        expect(year.previous.end.toISOString()).toBe('2025-12-11T03:00:00.000Z');
    });

    it('usa la misma cuenta para el período, el anterior y cada barra', () => {
        const sales = [{ at: new Date('2026-12-02T15:00:00Z'), amount: 100 }, { at: new Date('2026-12-09T15:00:00Z'), amount: 50 }, { at: new Date('2026-11-05T15:00:00Z'), amount: 70 }, { at: new Date('2026-11-20T15:00:00Z'), amount: 999 }];
        const result = buildInsights({
            period: 'month', now, timezone: TZ,
            totalsOf: (range) => ({ sold: sales.reduce((sum, sale) => (inInsightRange(sale.at, range) ? sum + sale.amount : sum), 0) }),
            listsOf: () => ({}),
        });
        expect(result.totals.sold).toBe(150);
        // Lo del 20 de noviembre queda fuera: hoy es 10.
        expect(result.previous.sold).toBe(70);
        expect(comparedTo(result)).toBe('que a esta fecha en noviembre');
        const columns = insightColumns(result.series, (row) => row.sold, String);
        expect(columns.map((row) => row.amount)).toEqual([100, 50, 0, 0, 0]);
        expect(columns[1]).toMatchObject({ name: 'del 8 al 14 de diciembre', strong: true });
    });

    it('ordena por monto y junta lo que se repite', () => {
        const rows = [{ id: 'a', n: 1, m: 10 }, { id: 'b', n: 1, m: 30 }, { id: 'a', n: 2, m: 25 }];
        expect(insightRanking(rows, (row) => row.id, (row) => ({ label: row.id.toUpperCase(), count: row.n, amount: row.m }))).toEqual([
            { key: 'a', label: 'A', count: 3, amount: 35 }, { key: 'b', label: 'B', count: 1, amount: 30 },
        ]);
    });
});

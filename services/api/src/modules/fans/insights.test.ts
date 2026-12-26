import { describe, expect, it } from 'vitest';
import { fansInsights, type FansEntry } from './insights.js';

const now = new Date('2026-05-10T15:00:00Z');
const entry = (day: string, netAmount: number, over: Partial<FansEntry> = {}): FansEntry => ({ entryType: 'subscription', status: 'succeeded', netAmount, payerUserId: 'ana', createdAt: new Date(`${day}T15:00:00Z`), ...over });

describe('estadísticas del creador', () => {
    it('no suma lo devuelto ni lo que el creador le paga a Simple', () => {
        const { totals, previous, lists } = fansInsights([
            entry('2026-05-02', 10), entry('2026-05-03', 20, { entryType: 'tip', payerUserId: 'luis' }),
            entry('2026-05-04', 99, { status: 'refunded' }), entry('2026-05-04', 99, { status: 'chargeback' }), entry('2026-05-04', 99, { entryType: 'saas_plan' }),
            entry('2026-04-02', 7), entry('2026-04-25', 50),
        ], [
            { status: 'active', startedAt: new Date('2026-05-02T15:00:00Z'), expiresAt: new Date('2026-06-02T15:00:00Z') },
            { status: 'expired', startedAt: new Date('2026-04-02T15:00:00Z'), expiresAt: new Date('2026-05-02T15:00:00Z') },
        ], 'month', now);
        expect(totals).toEqual({ earned: 30, sales: 2, averageSale: 15, newSubscribers: 1, lostSubscribers: 1, newBuyers: 1 });
        expect(previous).toMatchObject({ earned: 7, sales: 1, newBuyers: 1 });
        expect(lists.kinds.map((row) => row.label)).toEqual(['Propinas', 'Suscripciones']);
    });
});

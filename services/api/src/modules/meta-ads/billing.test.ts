import { describe, expect, it, vi } from 'vitest';

vi.mock('../../db/index.js', () => ({ db: {} }));
vi.mock('./service.js', () => ({ getReservedMetaAdCredit: async () => 0 }));

import { pendingRefundSince } from './billing.js';

const at = (day: number) => new Date(Date.UTC(2026, 11, day));

describe('pendingRefundSince', () => {
    it('sin solicitud no hay nada pendiente', () => {
        expect(pendingRefundSince([{ reason: 'rejected', createdAt: at(1) }])).toBeNull();
    });
    it('queda pendiente hasta que se registra la devolución', () => {
        const asked = [{ reason: 'refund_requested', createdAt: at(2) }];
        expect(pendingRefundSince(asked)).toEqual(at(2));
        expect(pendingRefundSince([...asked, { reason: 'refunded', createdAt: at(3) }])).toBeNull();
    });
    it('una solicitud nueva después de una devolución vuelve a quedar pendiente', () => {
        expect(pendingRefundSince([
            { reason: 'refunded', createdAt: at(3) },
            { reason: 'refund_requested', createdAt: at(4) },
        ])).toEqual(at(4));
    });
});

import { describe, expect, it } from 'vitest';
import { auditText } from './audit-text';

const money = (amount: number) => `$${amount}`;
const entry = (type: string, details: Record<string, unknown>, subject: string | null = null) => ({ seq: 1, type, at: '', by: null, subject, details });

describe('texto de la auditoría', () => {
    it('dice qué pasó, por qué y cuánto', () => {
        expect(auditText(entry('payment.refunded', { amountMinor: 5000, reason: 'Error' }, '#12'), money)).toEqual({ title: 'Anuló el cobro del pedido #12', detail: 'Error', amount: '−$5000', tone: 'danger' });
        expect(auditText(entry('shift.closed', { differenceMinor: -300, countedCashMinor: 9700 }), money)).toMatchObject({ detail: 'Faltaron $300', tone: 'danger' });
        expect(auditText(entry('order.discounted', { discountMinor: 0 }, '#3'), money).title).toBe('Quitó el descuento del pedido #3');
        expect(auditText(entry('credit.limit_changed', { from: null, to: 100 }, 'Ana'), money).title).toBe('Abrió la cuenta de Ana');
    });
    it('un evento desconocido no rompe la lista', () => {
        expect(auditText(entry('algo.nuevo', {}), money).title).toBe('Hizo un cambio');
    });
});

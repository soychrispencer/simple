import { describe, expect, it } from 'vitest';
import { statusPatchAfterPayment } from './payment-confirmation.js';

const unpaid = { status: 'pending', paymentStatus: 'pending' };

describe('statusPatchAfterPayment', () => {
    it('confirma la cita cuando entra el pago anticipado', () => {
        expect(statusPatchAfterPayment(unpaid, 'paid', 'auto')).toEqual({ status: 'confirmed' });
        expect(statusPatchAfterPayment(unpaid, 'partial', null)).toEqual({ status: 'confirmed' });
        expect(statusPatchAfterPayment(unpaid, 'waived', 'auto')).toEqual({ status: 'confirmed' });
    });

    it('respeta la aprobación manual', () => {
        expect(statusPatchAfterPayment(unpaid, 'paid', 'manual')).toEqual({});
    });

    it('no toca citas sin pago anticipado, ni revive canceladas', () => {
        expect(statusPatchAfterPayment({ status: 'pending', paymentStatus: 'not_required' }, 'paid', 'auto')).toEqual({});
        expect(statusPatchAfterPayment({ status: 'cancelled', paymentStatus: 'pending' }, 'paid', 'auto')).toEqual({});
        expect(statusPatchAfterPayment(unpaid, 'pending', 'auto')).toEqual({});
    });
});

import { describe, expect, it } from 'vitest';
import { appointmentReceivable } from './receivables.js';

const now = new Date('2026-12-25T15:00:00Z');
const appt = (patch: Partial<Parameters<typeof appointmentReceivable>[0]> = {}) => ({
    status: 'confirmed', paymentStatus: 'pending', bookingPaymentMethod: 'transfer', price: '35000', depositAmount: null,
    startsAt: new Date('2026-12-24T15:00:00Z'), endsAt: new Date('2026-12-24T16:00:00Z'), ...patch,
});
const future = { startsAt: new Date('2027-01-01T15:00:00Z'), endsAt: new Date('2027-01-01T16:00:00Z') };
const check = (patch = {}, paidSoFar = 0, transferNotified = false) => appointmentReceivable(appt(patch), { paidSoFar, transferNotified, now });

describe('lo que falta cobrar', () => {
    it('una cita que viene no es deuda', () => {
        expect(check(future)).toMatchObject({ kind: 'confirm', isDue: false, amountDue: 35000 });
        expect(check({ ...future, paymentStatus: 'partial' }, 10000)).toBeNull();
        expect(check({ ...future, paymentStatus: 'not_required' })).toBeNull();
    });
    it('se debe cuando termina o cuando se marca «Asistió»', () => {
        expect(check()?.isDue).toBe(true);
        const ongoing = { startsAt: new Date('2026-12-25T14:30:00Z'), endsAt: new Date('2026-12-25T15:30:00Z'), paymentStatus: 'not_required' };
        expect(check(ongoing)).toBeNull();
        expect(check({ ...ongoing, status: 'completed' })).toMatchObject({ kind: 'balance', isDue: true });
    });
    it('después de atender se debe el total, menos lo ya pagado', () => {
        expect(check({ depositAmount: '10000' })).toMatchObject({ isDeposit: false, amountDue: 35000 });
        expect(check({ depositAmount: '10000', paymentStatus: 'partial' }, 10000)?.amountDue).toBe(25000);
        expect(check({ ...future, depositAmount: '10000' })).toMatchObject({ isDeposit: true, amountDue: 10000 });
        expect(check({ depositAmount: '10000' }, 0, true)).toMatchObject({ isDeposit: true, amountDue: 10000 });
    });
    it('Mercado Pago se espera solo hasta la cita', () => {
        expect(check({ ...future, bookingPaymentMethod: 'mp' })?.kind).toBe('online');
        expect(check({ bookingPaymentMethod: 'mp' })).toMatchObject({ kind: 'confirm', isDue: true });
    });
    it('no cobra lo pagado, lo perdonado ni a quien no llegó', () => {
        for (const paymentStatus of ['paid', 'waived', 'refunded']) expect(check({ paymentStatus })).toBeNull();
        expect(check({ status: 'no_show' })).toBeNull();
        expect(check({ status: 'cancelled' })).toBeNull();
    });
});

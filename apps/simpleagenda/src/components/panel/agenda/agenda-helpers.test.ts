import { describe, expect, it } from 'vitest';
import type { AgendaAppointment } from '@/lib/agenda-api';
import { appointmentPaymentLabel, blockRangeLabel, overlapColumns, visibleRange } from './agenda-helpers';

describe('overlapColumns', () => {
    it('pone lado a lado las citas que se topan y deja solas a las demás', () => {
        const columns = overlapColumns([
            { id: 'c', start: 720, end: 780 },
            { id: 'a', start: 600, end: 660 },
            { id: 'b', start: 603, end: 653 },
        ]);
        expect(columns.get('a')).toEqual({ column: 0, columns: 2 });
        expect(columns.get('b')).toEqual({ column: 1, columns: 2 });
        expect(columns.get('c')).toEqual({ column: 0, columns: 1 });
    });

    it('reutiliza la columna libre cuando el tope es en cadena', () => {
        const columns = overlapColumns([
            { id: 'a', start: 600, end: 660 },
            { id: 'b', start: 630, end: 720 },
            { id: 'c', start: 660, end: 700 },
        ]);
        expect(columns.get('c')).toEqual({ column: 0, columns: 2 });
        expect(columns.get('b')).toEqual({ column: 1, columns: 2 });
    });
});

describe('textos del calendario', () => {
    it('nombra el pago según su estado', () => {
        const label = (price: string | null, paymentStatus: string) => appointmentPaymentLabel({ price, paymentStatus } as AgendaAppointment);
        expect(label('35000', 'pending')).toBe('Por pagar');
        expect(label('35000', 'paid')).toBe('Pagado');
        expect(label('35000', 'partial')).toBe('Abono');
        expect(label(null, 'pending')).toBeNull();
    });

    it('resume el horario de un bloqueo', () => {
        expect(blockRangeLabel(0, 1440)).toBe('Todo el día');
        expect(blockRangeLabel(840, 960)).toBe('14:00–16:00');
    });
});

it('la vista de día pide solo ese día', () => {
    const day = new Date(2026, 11, 24);
    const { from, to } = visibleRange('day', { day, week: day, month: day });
    expect(from).toBe(day.toISOString());
    expect(to).toBe(new Date(2026, 11, 24, 23, 59, 59, 999).toISOString());
});

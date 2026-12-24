import { describe, expect, it } from 'vitest';
import type { AgendaAppointment } from '@/lib/agenda-api';
import { appointmentDetail, blockRangeLabel, dayTimeline, overlapColumns, visibleRange } from './agenda-helpers';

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
        const label = (price: string | null, paymentStatus: string) => appointmentDetail({ price, paymentStatus, status: 'confirmed' } as AgendaAppointment, []);
        expect(label('35000', 'pending')).toBe('Cita, por pagar');
        expect(label('35000', 'paid')).toBe('Cita, pagada');
        expect(label('35000', 'partial')).toBe('Cita, con abono');
        expect(label(null, 'pending')).toBe('Cita');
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

describe('dayTimeline', () => {
    const item = (id: string, start: number, end: number, busy = true) => ({ id, start, end, busy });

    it('muestra lo libre entre dos citas y lo parte en cuartos de hora', () => {
        const items = dayTimeline([item('b', 15 * 60, 16 * 60), item('a', 10 * 60, 11 * 60)], 11 * 60 + 7);
        expect(items.map(({ id, start, end }) => [id, start, end])).toEqual([
            ['a', 600, 660], ['free-675', 675, 900], ['b', 900, 960],
        ]);
    });

    it('no ofrece espacios de menos de 30 minutos, dentro de otra cita ni en días pasados', () => {
        expect(dayTimeline([item('a', 600, 660), item('b', 680, 720)], 0)).toHaveLength(2);
        expect(dayTimeline([item('a', 600, 800), item('b', 620, 640), item('c', 800, 860)], 0)).toHaveLength(3);
        expect(dayTimeline([item('a', 600, 660), item('b', 900, 960)], null)).toHaveLength(2);
    });

    it('una cita cancelada deja su hora libre', () => {
        const items = dayTimeline([item('a', 600, 660), item('cancelada', 660, 720, false), item('b', 780, 840)], 0);
        expect(items.map(({ id }) => id)).toEqual(['a', 'cancelada', 'free-660', 'b']);
    });
});

import { describe, expect, it } from 'vitest';
import { lateOrderNote } from './late.js';

const now = new Date('2026-12-22T18:00:00Z');
const note = (takenAt?: string, original: string | null = null) => lateOrderNote(original, takenAt, 'America/Santiago', now);

describe('nota de un pedido tomado sin internet', () => {
    it('dice la hora del local, y el día si fue otro', () => {
        expect(note('2026-12-22T17:05:00Z', 'Sin sal')).toBe('Tomado sin internet a las 14:05. Sin sal');
        expect(note('2026-12-21T17:05:00Z')).toBe('Tomado sin internet el 21/12 a las 14:05');
    });
    it('no toca los pedidos recientes ni las horas sin sentido', () => {
        for (const value of [undefined, 'x', '2026-12-22T17:59:00Z', '2026-12-23T17:59:00Z', '2020-01-01T00:00:00Z']) expect(note(value, 'Hola')).toBe('Hola');
    });
    it('respeta el largo máximo', () => {
        expect(note('2026-12-22T17:05:00Z', 'a'.repeat(280))).toHaveLength(280);
    });
});

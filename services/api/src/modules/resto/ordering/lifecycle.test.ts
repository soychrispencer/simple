import { describe, expect, it } from 'vitest';
import { RESTO_ORDER_STATUSES } from '../../../db/schema/resto.js';
import { canTransition, isFinalStatus, transitionTimestamps } from './lifecycle.js';

const empty = { acceptedAt: null, readyAt: null, servedAt: null, closedAt: null, cancelledAt: null };
const now = new Date('2026-12-21T12:00:00Z');
const before = new Date('2026-12-21T11:50:00Z');

describe('ciclo del pedido', () => {
    it('avanza en orden, permite saltar pasos y no reabre lo terminado', () => {
        expect(canTransition('received', 'preparing')).toBe(true);
        expect(canTransition('received', 'ready')).toBe(true);
        expect(canTransition('ready', 'served')).toBe(true);
        for (const status of RESTO_ORDER_STATUSES) {
            expect(canTransition('closed', status)).toBe(false);
            expect(canTransition('cancelled', status)).toBe(false);
            expect(canTransition(status, 'received')).toBe(false);
        }
        expect(isFinalStatus('closed')).toBe(true);
        expect(isFinalStatus('served')).toBe(false);
    });

    it('solo vuelve atrás de listo a en preparación', () => {
        expect(canTransition('ready', 'preparing')).toBe(true);
        expect(canTransition('served', 'preparing')).toBe(false);
        expect(canTransition('served', 'ready')).toBe(false);
        expect(transitionTimestamps({ ...empty, acceptedAt: before, readyAt: before }, 'preparing', now))
            .toEqual({ acceptedAt: before, readyAt: null });
    });

    it('completa las horas saltadas sin pisar las reales', () => {
        expect(transitionTimestamps(empty, 'served', now)).toEqual({ acceptedAt: now, readyAt: now, servedAt: now });
        expect(transitionTimestamps({ ...empty, acceptedAt: before }, 'ready', now)).toEqual({ acceptedAt: before, readyAt: now });
        expect(transitionTimestamps(empty, 'cancelled', now)).toEqual({ cancelledAt: now });
    });
});

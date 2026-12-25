import type { RestoOrderStatus } from '../../../db/schema/resto.js';

/**
 * Ciclo del pedido (Fase 4): received → preparing → ready → served → closed.
 *
 * - Se puede avanzar saltando pasos: un local sin pantalla de cocina no tiene por
 *   qué marcar cada uno.
 * - La única vuelta atrás es `ready → preparing`, para corregir un "listo" por error.
 * - `closed` y `cancelled` son finales.
 */
export const ORDER_TRANSITIONS: Record<RestoOrderStatus, readonly RestoOrderStatus[]> = {
    received: ['preparing', 'ready', 'served', 'closed', 'cancelled'],
    preparing: ['ready', 'served', 'closed', 'cancelled'],
    ready: ['preparing', 'served', 'closed', 'cancelled'],
    served: ['closed', 'cancelled'],
    closed: [],
    cancelled: [],
};

export function canTransition(from: RestoOrderStatus, to: RestoOrderStatus): boolean {
    return ORDER_TRANSITIONS[from].includes(to);
}

export function isFinalStatus(status: RestoOrderStatus): boolean {
    return ORDER_TRANSITIONS[status].length === 0;
}

export type OrderTimestamps = {
    acceptedAt: Date | null;
    readyAt: Date | null;
    servedAt: Date | null;
    closedAt: Date | null;
    cancelledAt: Date | null;
};

/**
 * Horas que cambian al pasar a `to`. Los pasos saltados se completan con la hora
 * actual, salvo al anular: un pedido anulado conserva solo lo que ocurrió de verdad.
 */
export function transitionTimestamps(current: OrderTimestamps, to: RestoOrderStatus, now: Date): Partial<OrderTimestamps> {
    switch (to) {
        case 'preparing':
            return { acceptedAt: current.acceptedAt ?? now, readyAt: null };
        case 'ready':
            return { acceptedAt: current.acceptedAt ?? now, readyAt: now };
        case 'served':
            return { acceptedAt: current.acceptedAt ?? now, readyAt: current.readyAt ?? now, servedAt: now };
        case 'closed':
            return { acceptedAt: current.acceptedAt ?? now, closedAt: now };
        case 'cancelled':
            return { cancelledAt: now };
        default:
            return {};
    }
}

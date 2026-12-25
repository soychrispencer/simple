import { useSyncExternalStore } from 'react';
import { restoOrderingApi, restoTillApi, type CapturePaymentInput, type PlaceStaffOrderInput, type RestoApiError } from './resto-api';

/**
 * Ventas hechas sin internet. Cada una guarda el envío tal como salió, con su clave:
 * si el primer intento sí llegó, el servidor devuelve ese mismo pedido y no lo duplica.
 * El precio definitivo es siempre el del servidor; si cambió, la venta queda para revisar.
 */
export type QueuedSale = {
    id: string;
    userId: string;
    locationId: string;
    createdAt: string;
    title: string;
    lines: string[];
    totalMinor: number;
    order: { body: PlaceStaffOrderInput; key: string } | null;
    /** El pedido, una vez que el servidor lo recibió. */
    sent: { id: string; number: number } | null;
    /** Efectivo recibido. Sin `orderIds`, paga el pedido de esta misma venta. */
    payment: { body: CapturePaymentInput; key: string } | null;
    error: string | null;
};

const KEY = 'simpleresto:offline-sales';
const EMPTY: QueuedSale[] = [];
const listeners = new Set<() => void>();
/** Ventas que todavía están en pantalla: esperan por si se cobran en efectivo. */
const held = new Set<string>();
let raw: string | null = null;
let parsed: QueuedSale[] = EMPTY;

function read(): QueuedSale[] {
    const stored = localStorage.getItem(KEY);
    if (stored !== raw) {
        raw = stored;
        try {
            const value = JSON.parse(stored ?? '[]') as unknown;
            parsed = Array.isArray(value) ? value as QueuedSale[] : EMPTY;
        } catch {
            parsed = EMPTY;
        }
    }
    return parsed;
}

/** false: el navegador no pudo guardar; quien llama no debe dar la venta por hecha. */
function write(next: QueuedSale[]): boolean {
    try {
        localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
        return false;
    }
    listeners.forEach((listener) => listener());
    return true;
}

const patch = (id: string, changes: Partial<QueuedSale>) => write(read().map((sale) => (sale.id === id ? { ...sale, ...changes } : sale)));

export const enqueueSale = (sale: QueuedSale, hold = false): boolean => {
    if (hold) held.add(sale.id);
    return write([...read(), sale]);
};
export const releaseSale = (id: string) => void held.delete(id);
export const discardSale = (id: string) => void write(read().filter((sale) => sale.id !== id));

/** false: la venta ya se envió desde otra pestaña y hay que cobrarla en Caja. */
export function paySale(id: string, payment: QueuedSale['payment']): boolean {
    const sale = read().find((item) => item.id === id);
    return Boolean(sale && !sale.sent) && patch(id, { payment });
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('storage', listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
    };
};
export const useQueuedSales = () => useSyncExternalStore(subscribe, read, () => EMPTY);

/** Lo pasajero se reintenta solo; el resto necesita que alguien lo mire. */
const retryLater = (error: RestoApiError) => error.status === 0 || error.status === 401 || error.status === 429 || error.status >= 500 || error.code === 'idempotency_in_progress';

async function sendSale(sale: QueuedSale): Promise<'done' | 'later' | 'review'> {
    let sent = sale.sent;
    if (sale.order && !sent) {
        const result = await restoOrderingApi.placeOrder(sale.locationId, sale.order.body, sale.order.key, sale.createdAt);
        if (!result.ok) {
            if (retryLater(result.error)) return 'later';
            patch(sale.id, { error: result.error.message });
            return 'review';
        }
        sent = { id: result.data.id, number: result.data.number };
        patch(sale.id, { sent });
    }
    if (sale.payment) {
        const { body, key } = sale.payment;
        const result = await restoTillApi.capture(sale.locationId, { ...body, orderIds: body.orderIds.length > 0 || !sent ? body.orderIds : [sent.id] }, key);
        if (!result.ok) {
            if (retryLater(result.error)) return 'later';
            patch(sale.id, { error: result.error.message });
            return 'review';
        }
    }
    discardSale(sale.id);
    return 'done';
}

/** Envía en orden lo pendiente de esta persona. Devuelve cuántas ventas se registraron. */
export async function syncSales(userId: string, retryId?: string): Promise<number> {
    const run = async () => {
        let done = 0;
        for (const { id } of read().filter((sale) => sale.userId === userId && !held.has(sale.id) && (retryId ? sale.id === retryId : !sale.error))) {
            const sale = read().find((item) => item.id === id);
            if (!sale) continue;
            if (sale.error) patch(id, { error: null });
            const outcome = await sendSale({ ...sale, error: null });
            if (outcome === 'done') done += 1;
            if (outcome === 'later') break;
        }
        return done;
    };
    // Una sola pestaña envía a la vez.
    if (typeof navigator === 'undefined' || !navigator.locks) return run();
    return navigator.locks.request('simpleresto-offline-sales', { ifAvailable: true }, async (lock) => (lock ? run() : 0));
}

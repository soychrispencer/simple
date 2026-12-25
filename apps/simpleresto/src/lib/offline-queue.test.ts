import { beforeEach, describe, expect, it, vi } from 'vitest';

const placeOrder = vi.fn();
const capture = vi.fn();
vi.mock('./resto-api', () => ({ restoOrderingApi: { placeOrder: (...args: unknown[]) => placeOrder(...args) }, restoTillApi: { capture: (...args: unknown[]) => capture(...args) } }));

import { enqueueSale, paySale, releaseSale, syncSales, type QueuedSale } from './offline-queue';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) });
vi.stubGlobal('navigator', {});
const pending = () => JSON.parse(store.get('simpleresto:offline-sales') ?? '[]') as QueuedSale[];
const fail = (status: number, code: string) => ({ ok: false, error: { status, code, message: `falla ${code}` } });
const body = { channel: 'counter', tableId: null, items: [] } as unknown as NonNullable<QueuedSale['order']>['body'];
const sale = (id: string, extra: Partial<QueuedSale> = {}): QueuedSale => ({ id, userId: 'u1', locationId: 'l1', createdAt: '2026-12-22T17:00:00Z', title: id, lines: [], totalMinor: 5000, order: { body, key: `key-${id}` }, sent: null, payment: null, error: null, ...extra });
const cash = { body: { orderIds: [], split: null, tipMinor: 0, expectedAmountMinor: 5000, method: 'cash' as const, receivedMinor: 10_000 }, key: 'cash' };

beforeEach(() => {
    store.clear();
    placeOrder.mockReset().mockResolvedValue({ ok: true, data: { id: 'o1', number: 7 } });
    capture.mockReset().mockResolvedValue({ ok: true, data: {} });
});

describe('ventas sin internet', () => {
    it('envía el pedido con su clave original y después cobra ese pedido', async () => {
        enqueueSale(sale('a', { payment: cash }));
        expect(await syncSales('u1')).toBe(1);
        expect(placeOrder).toHaveBeenCalledWith('l1', body, 'key-a', '2026-12-22T17:00:00Z');
        expect(capture).toHaveBeenCalledWith('l1', expect.objectContaining({ orderIds: ['o1'], expectedAmountMinor: 5000 }), 'cash');
        expect(pending()).toEqual([]);
    });
    it('sin conexión se detiene y conserva todo', async () => {
        placeOrder.mockResolvedValue(fail(0, 'network'));
        enqueueSale(sale('a'));
        enqueueSale(sale('b'));
        expect(await syncSales('u1')).toBe(0);
        expect(placeOrder).toHaveBeenCalledTimes(1);
        expect(pending().map((item) => item.error)).toEqual([null, null]);
    });
    it('si falla el cobro no repite el pedido, y las demás siguen', async () => {
        capture.mockResolvedValueOnce(fail(409, 'conflict'));
        enqueueSale(sale('a', { payment: cash }));
        enqueueSale(sale('b'));
        expect(await syncSales('u1')).toBe(1);
        expect(pending()).toMatchObject([{ id: 'a', sent: { number: 7 }, error: 'falla conflict' }]);
        expect(await syncSales('u1')).toBe(0);
        expect(await syncSales('u1', 'a')).toBe(1);
        expect(placeOrder).toHaveBeenCalledTimes(2);
    });
    it('espera a que se cierre la venta en pantalla y no envía las de otra persona', async () => {
        enqueueSale(sale('a'), true);
        enqueueSale(sale('b', { userId: 'u2' }));
        expect(await syncSales('u1')).toBe(0);
        expect(paySale('a', cash)).toBe(true);
        releaseSale('a');
        expect(await syncSales('u1')).toBe(1);
        expect(capture).toHaveBeenCalledTimes(1);
        expect(paySale('a', cash)).toBe(false);
        expect(pending().map((item) => item.id)).toEqual(['b']);
    });
});

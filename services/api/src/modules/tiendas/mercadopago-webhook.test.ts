import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getPaymentById: vi.fn(), update: vi.fn(), order: { id: 'pedido-1', orderNumber: 'ST-1', storeId: 't', totalClp: 50_000, status: 'pending_payment', paymentStatus: 'pending', paidAt: null } }));
vi.mock('../mercadopago/service.js', async (original) => ({ ...await original<object>(), getPaymentById: mocks.getPaymentById }));
vi.mock('../../lib/tiendas-email.js', async (original) => ({ ...await original<object>(), sendTiendaOrderStatusEmailToBuyer: vi.fn() }));
vi.mock('../../db/index.js', () => ({
    pgClient: {},
    db: {
        query: { tiendaOrders: { findFirst: async () => mocks.order }, tiendaStores: { findFirst: async () => ({ id: 't', mpAccessToken: 'x', displayName: 'Tienda' }) } },
        transaction: async (run: (tx: unknown) => unknown) => run({
            select: () => ({ from: () => ({ where: () => ({ for: async () => [mocks.order] }) }) }),
            update: () => ({ set: (values: unknown) => ({ where: async () => mocks.update(values) }) }),
        }),
    },
}));

import { handleTiendaMercadoPagoWebhook } from './service.js';

const pay = (payment: Record<string, unknown>) => {
    mocks.getPaymentById.mockResolvedValue({ status: 'approved', external_reference: 'pedido-1', transaction_amount: 50_000, currency_id: 'CLP', ...payment });
    return handleTiendaMercadoPagoWebhook({ orderNumber: 'ST-1', paymentId: '77' });
};

describe('aviso de pago en SimpleTiendas', () => {
    beforeEach(() => {
        mocks.update.mockClear();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('marca pagado el pedido con el pago correcto', async () => {
        expect(await pay({})).toEqual({ ok: true, updated: true });
        expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'paid', paymentStatus: 'approved' }));
    });

    it.each([
        ['sin referencia', { external_reference: undefined }],
        ['de otro pedido', { external_reference: 'pedido-2' }],
        ['por un monto menor', { transaction_amount: 1_000 }],
        ['en otra moneda', { currency_id: 'USD' }],
    ])('rechaza un pago %s', async (_name, payment) => {
        expect(await pay(payment)).toMatchObject({ updated: false });
        expect(mocks.update).not.toHaveBeenCalled();
    });

    it('espera si el pago sigue pendiente', async () => {
        expect(await pay({ status: 'pending' })).toEqual({ ok: true, updated: false });
        expect(mocks.update).not.toHaveBeenCalled();
    });
});

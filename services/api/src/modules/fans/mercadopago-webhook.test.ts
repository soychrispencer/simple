import { beforeEach, describe, expect, it, vi } from 'vitest';

const mp = vi.hoisted(() => ({ getPaymentById: vi.fn(), isMercadoPagoConfigured: vi.fn(() => true) }));
vi.mock('../mercadopago/service.js', async (original) => ({ ...await original<object>(), ...mp }));
const fulfill = vi.hoisted(() => vi.fn());
vi.mock('./service.js', async (original) => ({ ...await original<object>(), fulfillFansCheckoutOrder: fulfill }));

import type { DrizzleDb } from '../../db/index.js';
import { processFansMercadoPagoPayment } from './mercadopago-webhook.js';

function setup(orderStatus = 'pending') {
    const order = { id: 'orden-1', status: orderStatus, provider: 'mercadopago', orderKind: 'saas_plan', payerUserId: 'u', amount: 9990, metadataJson: {} };
    const updates: Array<Record<string, unknown>> = [];
    const db = {
        select: () => ({ from: () => ({ where: () => ({ limit: async () => [order] }) }) }),
        update: () => ({ set: (values: Record<string, unknown>) => ({ where: async () => { updates.push(values); } }) }),
    } as unknown as DrizzleDb;
    return { updates, run: () => processFansMercadoPagoPayment({ db, paymentId: '77', collectorId: '' }) };
}

describe('aviso de pago en SimpleFans', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        mp.getPaymentById.mockReset();
        fulfill.mockReset().mockResolvedValue({ ok: true, alreadyApproved: false, order: {} });
    });

    it('confirma un pago aprobado', async () => {
        mp.getPaymentById.mockResolvedValue({ status: 'approved', external_reference: 'orden-1' });
        expect((await setup().run()).status).toBe(200);
        expect(fulfill).toHaveBeenCalledOnce();
    });

    it('pide un nuevo aviso si Mercado Pago no responde, al buscar o al confirmar', async () => {
        mp.getPaymentById.mockRejectedValue(new Error('caído'));
        expect((await setup().run()).status).toBe(503);
        mp.getPaymentById.mockReset().mockResolvedValueOnce({ status: 'approved', external_reference: 'orden-1' }).mockRejectedValue(new Error('caído'));
        expect((await setup().run()).status).toBe(503);
        expect(fulfill).not.toHaveBeenCalled();
    });

    it('descarta un pago que no existe', async () => {
        mp.getPaymentById.mockRejectedValue(Object.assign(new Error('not found'), { status: 404 }));
        expect(await setup().run()).toMatchObject({ status: 200, body: { ignored: true } });
    });

    it('no acepta un pago sin referencia', async () => {
        mp.getPaymentById.mockResolvedValueOnce({ external_reference: 'orden-1' }).mockResolvedValue({ status: 'approved' });
        await setup().run();
        expect(fulfill).not.toHaveBeenCalled();
    });

    it('entrega la compra si el segundo intento se aprueba tras un rechazo', async () => {
        mp.getPaymentById.mockResolvedValue({ status: 'approved', external_reference: 'orden-1' });
        const { run, updates } = setup('declined');
        expect((await run()).status).toBe(200);
        expect(updates[0]).toMatchObject({ status: 'pending' });
        expect(fulfill).toHaveBeenCalledOnce();
    });
});

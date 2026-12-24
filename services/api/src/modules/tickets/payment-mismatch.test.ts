import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ticketOrders, ticketPayments } from '../../db/schema/tickets.js';

type Row = Record<string, any>;
const state = vi.hoisted(() => ({ order: {} as Row, payment: {} as Row, release: vi.fn(), fulfill: vi.fn() }));
vi.mock('./fulfillment.js', () => ({ releaseOrderHoldsTx: state.release, fulfillPaidOrderTx: state.fulfill }));
vi.mock('../../db/index.js', () => {
    const rowOf = (table: unknown) => (table === ticketOrders ? state.order : table === ticketPayments ? state.payment : {});
    const query = (rows: Row[]) => Object.assign(Promise.resolve(rows), { limit: () => query(rows), for: () => query(rows) });
    const tx = {
        select: () => ({ from: (table: unknown) => ({ where: () => query([{ ...rowOf(table) }]) }) }),
        update: (table: unknown) => ({ set: (values: Row) => ({ where: async () => { Object.assign(rowOf(table), values); } }) }),
    };
    return {
        pgClient: {},
        db: {
            insert: () => ({ values: async () => undefined }),
            // Como la base real: si algo falla, los cambios se deshacen.
            transaction: async (run: (value: unknown) => unknown) => {
                const before = [{ ...state.order }, { ...state.payment }] as const;
                try {
                    return await run(tx);
                } catch (error) {
                    [state.order, state.payment] = before;
                    throw error;
                }
            },
        },
    };
});

import { applyVerifiedPaymentConfirmation } from './payments-webhook.js';

const confirm = (payload: Row = {}, providerPaymentId = 'pago-1') => applyVerifiedPaymentConfirmation({
    orderId: 'orden-1', provider: 'mercadopago', providerPaymentId, confirmedVia: 'webhook',
    providerPayload: { status: 'approved', transaction_amount: 4_000, currency_id: 'CLP', external_reference: 'orden-1', ...payload },
});

describe('pago por un monto distinto en SimpleTickets', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        state.order = { id: 'orden-1', status: 'awaiting_payment', totalAmount: 10_000, currency: 'CLP' };
        state.payment = { id: 'p', status: 'created', amount: 10_000, currency: 'CLP', providerPaymentId: null };
    });

    it.each([
        ['otro monto', { transaction_amount: 4_000 }, 4_000, 'CLP'],
        ['otra moneda', { transaction_amount: 10_000, currency_id: 'USD' }, 10_000, 'USD'],
    ])('con %s queda en revisión, libera los cupos y registra lo recibido', async (_name, payload, amount, currency) => {
        expect(await confirm(payload)).toEqual({ status: 'payment_review', issuedCount: 0 });
        expect(state.order.status).toBe('payment_review');
        expect(state.payment).toMatchObject({ status: 'approved', amount, currency, providerPaymentId: 'pago-1' });
        expect(state.release).toHaveBeenCalledOnce();
        expect(state.fulfill).not.toHaveBeenCalled();
    });

    it.each(['paid', 'partially_refunded', 'refund_pending', 'refunded'])('no cambia una orden %s', async (status) => {
        state.order.status = status;
        state.payment = { ...state.payment, status: 'approved', providerPaymentId: 'pago-bueno' };
        await expect(confirm()).rejects.toMatchObject({ code: 'PAYMENT_AMOUNT_MISMATCH' });
        expect(state.order.status).toBe(status);
        expect(state.payment.providerPaymentId).toBe('pago-bueno');
        expect(state.release).not.toHaveBeenCalled();
    });

    it('un segundo cobro equivocado no tapa el primero', async () => {
        await confirm();
        await expect(confirm({ transaction_amount: 1 }, 'pago-2')).rejects.toMatchObject({ code: 'PAYMENT_AMOUNT_MISMATCH' });
        expect(state.payment).toMatchObject({ providerPaymentId: 'pago-1', amount: 4_000 });
    });
});

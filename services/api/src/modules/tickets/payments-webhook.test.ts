import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const state = vi.hoisted(() => ({ events: [] as Row[] }));
vi.mock('../mercadopago/service.js', async (original) => ({ ...await original<object>(), verifyMercadoPagoWebhookSignature: vi.fn(({ xSignature }) => xSignature === 'buena') }));
vi.mock('../../db/index.js', () => ({
    pgClient: {},
    db: {
        insert: () => ({ values: (row: Row) => ({ onConflictDoNothing: () => ({ returning: async () => {
            if (row.externalEventId && state.events.some((event) => event.externalEventId === row.externalEventId)) return [];
            const saved = { id: `ev-${state.events.length}`, ...row };
            state.events.push(saved);
            return [saved];
        } }) }) }),
        update: () => ({ set: (values: Row) => ({ where: async () => { Object.assign(state.events.at(-1)!, values); } }) }),
        query: {
            ticketOrders: { findFirst: async () => ({ id: 'orden-1', eventId: 'evento-1' }) },
            ticketEvents: { findFirst: async () => ({ organizerId: 'org-1' }) },
            ticketPaymentWebhookEvents: { findFirst: async () => state.events.at(-1) },
        },
        // La confirmación real se cubre aparte: aquí solo importa si se vuelve a intentar.
        transaction: async () => ({ status: 'paid', issuedCount: 1, deliveryId: null, deliveryIds: [] }),
    },
}));

import { handleMercadoPagoTicketsWebhook } from './payments-webhook.js';

const verify = vi.fn();
const send = (xSignature = 'buena', body: Row = { id: 501, type: 'payment', data: { id: 77 } }) => handleMercadoPagoTicketsWebhook({
    orderPublicId: 'pub-1', xSignature, xRequestId: 'r', body, gateway: { verifyPaymentServerToServer: verify } as never,
});

describe('aviso de pago en SimpleTickets', () => {
    beforeEach(() => {
        state.events.length = 0;
        verify.mockReset().mockResolvedValue({ status: 'approved' });
    });

    it('vuelve a procesar el mismo aviso si antes falló', async () => {
        verify.mockRejectedValueOnce(new Error('caído'));
        expect((await send()).statusCode).toBe(500);
        expect((await send()).statusCode).toBe(200);
        expect(state.events).toHaveLength(1);
        expect(state.events[0]).toMatchObject({ processingStatus: 'processed', errorMessage: null });
    });

    it('no repite un aviso ya procesado', async () => {
        await send();
        expect((await send()).statusCode).toBe(200);
        expect(verify).toHaveBeenCalledOnce();
    });

    it('un aviso falso no bloquea al verdadero', async () => {
        expect((await send('falsa')).statusCode).toBe(401);
        expect((await send()).statusCode).toBe(200);
        expect(verify).toHaveBeenCalledOnce();
    });

    it('sin id propio procesa cada cambio de estado', async () => {
        const body = { type: 'payment', data: { id: 77 } };
        await send('buena', body);
        await send('buena', body);
        expect(verify).toHaveBeenCalledTimes(2);
    });
});

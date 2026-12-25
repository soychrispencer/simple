import { requestMercadoPago } from './service.js';

/**
 * Mercado Pago Point (API de Orders): enviar un cobro a una terminal.
 * https://www.mercadopago.com/developers/es/docs/mp-point
 */
export type PointOrderStatus = 'created' | 'at_terminal' | 'action_required' | 'processed' | 'refunded' | 'failed' | 'expired' | 'canceled';
export type PointOrder = {
    id: string;
    status: PointOrderStatus | (string & {});
    external_reference?: string;
    transactions?: { payments?: Array<{ id?: string; amount?: string; paid_amount?: string; status?: string }> };
};
export type PointTerminal = { id: string; pos_id?: number | string; store_id?: number | string; external_pos_id?: string; operating_mode?: 'PDV' | 'STANDALONE' | 'SELF_SERVICE' | (string & {}) };

type Auth = { accessToken: string; signal?: AbortSignal };

export function createPointOrder(input: { externalReference: string; terminalId: string; amount: string; description: string; ticketNumber?: string; expiresInMinutes: number; idempotencyKey: string }, auth: Auth): Promise<PointOrder> {
    return requestMercadoPago('/v1/orders', {
        method: 'POST',
        ...auth,
        idempotencyKey: input.idempotencyKey,
        body: {
            type: 'point',
            external_reference: input.externalReference,
            expiration_time: `PT${input.expiresInMinutes}M`,
            transactions: { payments: [{ amount: input.amount }] },
            config: { point: { terminal_id: input.terminalId, print_on_terminal: 'seller_ticket', ...(input.ticketNumber ? { ticket_number: input.ticketNumber } : {}) } },
            description: input.description.slice(0, 150),
        },
    });
}

export const getPointOrder = (id: string, auth: Auth) => requestMercadoPago<PointOrder>(`/v1/orders/${encodeURIComponent(id)}`, { method: 'GET', ...auth });

/** Si ya está en la terminal, Mercado Pago solo acepta el aviso: hay que volver a leer la orden. */
export async function cancelPointOrder(id: string, auth: Auth): Promise<void> {
    await requestMercadoPago(`/v1/orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', ...auth, idempotencyKey: `cancel-${id}`, headers: { 'x-allow-cancelable-status': 'at_terminal' } });
}

export async function listPointTerminals(auth: Auth): Promise<PointTerminal[]> {
    const payload = await requestMercadoPago<{ data?: { terminals?: PointTerminal[] } }>('/terminals/v1/list?limit=50&offset=0', { method: 'GET', ...auth });
    return Array.isArray(payload.data?.terminals) ? payload.data.terminals : [];
}

/** En modo PDV la terminal recibe cobros desde la caja; deja de cobrar suelta. */
export async function setPointTerminalMode(id: string, mode: 'PDV' | 'STANDALONE', auth: Auth): Promise<void> {
    await requestMercadoPago('/terminals/v1/setup', { method: 'PATCH', ...auth, body: { terminals: [{ id, operating_mode: mode }] } });
}

/** Se inyecta para poder probar sin red. */
export const pointGateway = { createPointOrder, getPointOrder, cancelPointOrder, listPointTerminals, setPointTerminalMode };
export type PointGateway = typeof pointGateway;

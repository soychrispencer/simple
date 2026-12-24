import { logger } from '@simple/logger';
import type { DrizzleDb } from '../../db/index.js';
import { confirmMercadoPagoOrder, findFansOrderIdForMpPayment } from './checkout-service.js';

/**
 * Procesa el aviso de un pago. Solo responde 200 cuando no queda nada por hacer:
 * con cualquier falla pasajera responde 503 para que Mercado Pago vuelva a avisar.
 */
export async function processFansMercadoPagoPayment(input: {
    db: DrizzleDb;
    paymentId: string;
    collectorId: string;
}): Promise<{ status: 200 | 503; body: Record<string, unknown> }> {
    const retry = (reason: string) => {
        logger.error('[fans] pago de Mercado Pago sin confirmar; se espera un nuevo aviso', undefined, { paymentId: input.paymentId, reason });
        return { status: 503 as const, body: { ok: false, error: 'No pudimos confirmar el pago todavía.' } };
    };

    try {
        const orderId = await findFansOrderIdForMpPayment(input);
        if (!orderId) return { status: 200, body: { ok: true, ignored: true } };

        const result = await confirmMercadoPagoOrder({ db: input.db, orderId, paymentId: input.paymentId });
        if (result.ok) return { status: 200, body: { ok: true } };
        if (result.status >= 500) return retry(result.error);
        // Pendiente o rechazado: si cambia de estado, Mercado Pago envía otro aviso.
        return { status: 200, body: { ok: true, confirmed: false } };
    } catch (error) {
        return retry(error instanceof Error ? error.message : String(error));
    }
}

import { createHmac, timingSafeEqual } from 'node:crypto';

/** Firma de Uber: HMAC-SHA256 en hexadecimal del cuerpo tal como llegó. */
export function verifyUberDirectSignature(rawBody: string, signature: string | null | undefined, signingKey: string): boolean {
    if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac('sha256', signingKey).update(rawBody).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

export type UberDirectNotification = { deliveryId: string; externalId: string | null };

/**
 * Qué entrega cambió. null = aviso que no interesa: la posición del repartidor llega
 * cada 20 segundos y el cliente ya la ve en la página de Uber.
 */
export function parseUberDirectNotification(rawBody: string): UberDirectNotification | null {
    let body: any;
    try {
        body = JSON.parse(rawBody);
    } catch {
        return null;
    }
    if (body?.kind !== 'event.delivery_status') return null;
    const deliveryId = body.delivery_id ?? body.data?.id;
    if (typeof deliveryId !== 'string' || !deliveryId) return null;
    return { deliveryId, externalId: typeof body.data?.external_id === 'string' ? body.data.external_id : null };
}

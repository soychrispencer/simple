import { and, asc, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import { restoLocations, restoOrders, restoPayments } from '../../../db/schema/resto.js';
import type { PointOrder } from '../../mercadopago/point.js';
import { MercadoPagoApiError } from '../../mercadopago/service.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { RESTO_VERTICAL, type RestoLocationRow } from '../tenant/service.js';
import { cancelLinks, orderIdsOf, type PaymentRow } from './ledger.js';
import { applyProviderPayment, REQUEST_TIMEOUT_MS, TERMINAL_TTL_MS, toMajor, withSellerToken, type MercadoPagoGateway } from './mercadopago.js';
import { getRestoMercadoPagoAccount } from './mercadopago-account.js';

/** Cobro en una terminal Point. Es el mismo cobro de Mercado Pago que el enlace, por otra puerta. */
export type PointTerminalDto = {
    id: string;
    /** "NEWLAND_N950__N950NCB801293324" → "N950NCB801293324". */
    label: string;
    /** false: cobra suelta y no recibe cobros desde la caja. */
    ready: boolean;
};

const auth = (accessToken: string) => ({ accessToken, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
const WORKER_MS = 15_000;
const RETRY_MS = 1_500;

export async function listTerminals(db: any, gateway: MercadoPagoGateway, accountId: string): Promise<PointTerminalDto[]> {
    if (!await getRestoMercadoPagoAccount(db, accountId)) return [];
    try {
        const terminals = await withSellerToken(db, gateway, accountId, (token) => gateway.listPointTerminals(auth(token)));
        return terminals.map((item) => ({ id: item.id, label: item.external_pos_id || (item.id.split('__')[1] ?? item.id), ready: item.operating_mode === 'PDV' || item.operating_mode === 'SELF_SERVICE' }));
    } catch (error) {
        console.warn('[resto] no se pudieron leer las terminales de Mercado Pago', error);
        throw new DomainError('conflict', 'Mercado Pago no respondió. Inténtalo de nuevo.', { reason: 'mercadopago_unavailable' });
    }
}

export async function activateTerminal(db: any, gateway: MercadoPagoGateway, accountId: string, terminalId: string): Promise<PointTerminalDto[]> {
    const known = await listTerminals(db, gateway, accountId);
    if (!known.some((item) => item.id === terminalId)) throw new DomainError('not_found', 'No encontramos esa terminal en tu cuenta de Mercado Pago.');
    try {
        await withSellerToken(db, gateway, accountId, (token) => gateway.setPointTerminalMode(terminalId, 'PDV', auth(token)));
    } catch (error) {
        console.warn('[resto] no se pudo preparar una terminal', error);
        throw new DomainError('conflict', 'Mercado Pago no pudo preparar la terminal. Revisa que esté encendida y con conexión.', { reason: 'mercadopago_unavailable' });
    }
    return known.map((item) => (item.id === terminalId ? { ...item, ready: true } : item));
}

const isBusy = (error: unknown) => error instanceof MercadoPagoApiError && error.status === 409;

/** Envía el cobro a la terminal si aún no está ahí. Repetible: la clave evita cobrar dos veces. */
export async function ensureTerminalOrder(db: any, gateway: MercadoPagoGateway, paymentId: string): Promise<void> {
    const [row]: Array<{ payment: PaymentRow; location: RestoLocationRow }> = await db.select({ payment: restoPayments, location: restoLocations }).from(restoPayments)
        .innerJoin(restoLocations, eq(restoLocations.id, restoPayments.locationId)).where(eq(restoPayments.id, paymentId)).limit(1);
    if (!row || row.payment.status !== 'pending' || row.payment.providerOrderId || !row.payment.terminalId) return;
    const { payment, location } = row;
    const [first] = await db.select({ number: restoOrders.number }).from(restoOrders).where(eq(restoOrders.id, (await orderIdsOf(db, payment.id))[0])).limit(1);
    const total = toMajor(payment.amountMinor + payment.tipMinor, payment.currency);
    const send = (attempt: number) => withSellerToken(db, gateway, payment.accountId, (token) => gateway.createPointOrder({
        externalReference: payment.id,
        terminalId: payment.terminalId as string,
        amount: Number.isInteger(total) ? String(total) : total.toFixed(2),
        description: payment.tableName ? `${location.name} · ${payment.tableName}` : location.name,
        ticketNumber: first ? String(first.number) : undefined,
        expiresInMinutes: TERMINAL_TTL_MS / 60_000,
        idempotencyKey: attempt === 0 ? payment.id : `${payment.id}-${attempt}`,
    }, auth(token)));
    try {
        let order: PointOrder | null = null;
        let attempt = 0;
        for (let tries = 0; !order; tries += 1) {
            try {
                order = await send(attempt);
            } catch (error) {
                // Sin respuesta: se repite con la misma clave, que no crea otro cobro.
                // Ocupada: el cobro anterior tarda un momento en salir; MP ya dijo que no, así que la clave cambia.
                if (tries >= 2 || (error instanceof MercadoPagoApiError && !isBusy(error))) throw error;
                if (isBusy(error)) attempt += 1;
                await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
            }
        }
        await db.update(restoPayments).set({ providerOrderId: order.id, updatedAt: new Date() }).where(eq(restoPayments.id, payment.id));
    } catch (error) {
        await db.update(restoPayments).set({ status: 'failed', updatedAt: new Date() }).where(and(eq(restoPayments.id, payment.id), eq(restoPayments.status, 'pending')));
        if (error instanceof DomainError) throw error;
        console.error('[resto] no se pudo enviar el cobro a la terminal', error);
        throw new DomainError('conflict', isBusy(error)
            ? 'La terminal tiene otro cobro en pantalla. Termínalo o cancélalo ahí e inténtalo de nuevo.'
            : 'No pudimos enviar el cobro a la terminal. Revisa que esté encendida y con conexión.', { reason: isBusy(error) ? 'terminal_busy' : 'mercadopago_unavailable' });
    }
}

/** Aplica el estado de la orden. Solo se confía en una orden leída directamente de Mercado Pago. */
export async function applyPointOrder(db: any, paymentId: string, order: PointOrder, correlationId: string): Promise<DomainEventEnvelope[]> {
    if (order.external_reference !== paymentId) return [];
    const [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1);
    if (!payment?.terminalId || (payment.providerOrderId ?? order.id) !== order.id) return [];
    if (!payment.providerOrderId) await db.update(restoPayments).set({ providerOrderId: order.id, updatedAt: new Date() }).where(eq(restoPayments.id, paymentId));
    if (order.status === 'processed' || order.status === 'refunded') {
        const paid = order.transactions?.payments?.[0];
        return applyProviderPayment(db, paymentId, {
            id: paid?.id ?? order.id,
            status: order.status === 'processed' ? 'approved' : 'refunded',
            external_reference: paymentId,
            transaction_amount: Number(paid?.paid_amount ?? paid?.amount),
            // La orden no trae moneda: la terminal cobra en la de la cuenta del local.
            currency_id: payment.currency,
        }, correlationId);
    }
    if (!['failed', 'expired', 'canceled'].includes(order.status)) return [];
    return db.transaction(async (tx: any) => {
        const [locked]: PaymentRow[] = await tx.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1).for('update');
        if (locked.status !== 'pending') return [];
        const events = await cancelLinks(tx, { actor: { type: 'system' }, vertical: RESTO_VERTICAL, businessId: locked.accountId, locationId: locked.locationId, correlationId, causationId: null, now: new Date() }, [locked]);
        await writeOutbox(tx, events);
        return events;
    });
}

export async function syncPointPayment(db: any, gateway: MercadoPagoGateway, payment: PaymentRow, correlationId: string): Promise<DomainEventEnvelope[]> {
    const order = await withSellerToken(db, gateway, payment.accountId, (token) => gateway.getPointOrder(payment.providerOrderId as string, auth(token)));
    return applyPointOrder(db, payment.id, order, correlationId);
}

/**
 * Notificación de una orden (firma ya verificada). `reference` viene en el cuerpo y solo
 * sirve de pista si nunca supimos el id de la orden: siempre se vuelve a leer en Mercado Pago.
 */
export async function handlePointNotification(db: any, gateway: MercadoPagoGateway, providerOrderId: string, reference: string | null, correlationId: string): Promise<DomainEventEnvelope[]> {
    let [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.providerOrderId, providerOrderId)).limit(1);
    if (!payment && reference) [payment] = await db.select().from(restoPayments).where(and(eq(restoPayments.id, reference), isNotNull(restoPayments.terminalId), isNull(restoPayments.providerOrderId))).limit(1);
    return payment ? syncPointPayment(db, gateway, { ...payment, providerOrderId }, correlationId) : [];
}

/** Pide sacar el cobro de la terminal. Si el cliente ya está pagando, manda lo que diga Mercado Pago. */
export async function cancelTerminalCharge(db: any, gateway: MercadoPagoGateway, payment: PaymentRow, correlationId: string): Promise<DomainEventEnvelope[]> {
    if (!payment.providerOrderId) return [];
    try {
        await withSellerToken(db, gateway, payment.accountId, (token) => gateway.cancelPointOrder(payment.providerOrderId as string, auth(token)));
    } catch (error) {
        if (!(error instanceof MercadoPagoApiError)) throw error;
    }
    return syncPointPayment(db, gateway, payment, correlationId);
}

/**
 * Relee los cobros enviados a una terminal. La notificación es más rápida, pero
 * se configura fuera de aquí: sin ella, un pago hecho con la caja cerrada se perdería.
 */
export async function syncTerminalPayments(db: any, gateway: MercadoPagoGateway, now = new Date()): Promise<boolean> {
    const rows: PaymentRow[] = await db.select().from(restoPayments).where(and(
        eq(restoPayments.status, 'pending'), isNotNull(restoPayments.providerOrderId), gt(restoPayments.createdAt, new Date(now.getTime() - 24 * 60 * 60_000)),
    )).orderBy(asc(restoPayments.createdAt)).limit(50);
    let changed = false;
    for (const payment of rows) {
        try {
            changed = (await syncPointPayment(db, gateway, payment, `point-sync-${payment.id}`)).length > 0 || changed;
        } catch (error) {
            console.warn('[resto] no se pudo consultar un cobro en terminal', payment.id, error);
        }
    }
    return changed;
}

export function startPointWorker(db: any, gateway: MercadoPagoGateway, options: { onProcessed?: () => void } = {}): { stop: () => void } {
    let running = false;
    const timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
            if (await syncTerminalPayments(db, gateway)) options.onProcessed?.();
        } catch (error) {
            console.error('[resto] cobros en terminal', error);
        } finally {
            running = false;
        }
    }, WORKER_MS);
    timer.unref?.();
    return { stop: () => clearInterval(timer) };
}

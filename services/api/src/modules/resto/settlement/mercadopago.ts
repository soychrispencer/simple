import { and, eq } from 'drizzle-orm';
import { CURRENCY_MINOR_DIGITS, isCurrencyCode } from '@simple/utils';
import { restoLocations, restoOrders, restoPaymentOrders, restoPayments } from '../../../db/schema/resto.js';
import { isLocalHostname, resolveMercadoPagoPreferenceCheckoutUrl } from '../../mercadopago/checkout-helpers.js';
import { getMercadoPagoOperatorAppOrigin, refreshMercadoPagoOperatorOAuthToken } from '../../mercadopago/operator-oauth.js';
import {
    createCheckoutPreference,
    expireCheckoutPreference,
    getPaymentById,
    MercadoPagoApiError,
    searchPaymentsByExternalReference,
} from '../../mercadopago/service.js';
import { pointGateway, type PointGateway } from '../../mercadopago/point.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { RESTO_VERTICAL, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { paymentCapturedV1, paymentRequestedV1 } from './events.js';
import { cancelExcessLinks, cancelPendingLinks, orderIdsOf, pendingLinksFor, refreshPaid, type PaymentRow } from './ledger.js';
import { getRestoMercadoPagoAccount, updateRestoMercadoPagoTokens } from './mercadopago-account.js';
import { closeSettledCounterOrders } from '../ordering/service.js';
import type { ChargeInput, PaymentLinkInput } from './schemas.js';
import { cancelTerminalCharge, ensureTerminalOrder, syncPointPayment } from './point.js';
import { dueOf } from './split.js';
import {
    findOpenShift,
    insertPaymentLines,
    lockChargeableOrders,
    lockOrders,
    markRefunded,
} from './service.js';

/** Funciones del Core que usa el cobro; se inyectan para poder probar sin red. */
export type MercadoPagoGateway = {
    createCheckoutPreference: typeof createCheckoutPreference;
    expireCheckoutPreference: typeof expireCheckoutPreference;
    getPaymentById: typeof getPaymentById;
    searchPaymentsByExternalReference: typeof searchPaymentsByExternalReference;
    refreshToken: typeof refreshMercadoPagoOperatorOAuthToken;
} & PointGateway;

export const mercadoPagoGateway: MercadoPagoGateway = {
    createCheckoutPreference,
    expireCheckoutPreference,
    getPaymentById,
    searchPaymentsByExternalReference,
    refreshToken: refreshMercadoPagoOperatorOAuthToken,
    ...pointGateway,
};

/** Un enlace viejo no debe poder pagarse horas después de que la mesa se fue. */
export const PAYMENT_LINK_TTL_MS = 60 * 60 * 1000;
/** El cliente paga al momento; más corto, para no retener la parte de los demás. */
const GUEST_LINK_TTL_MS = 15 * 60 * 1000;
/** En la terminal el cliente está presente: si no paga pronto, el cobro sale de la pantalla. */
export const TERMINAL_TTL_MS = 10 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 12_000;

export function toMajor(amountMinor: number, currency: string): number {
    const digits = isCurrencyCode(currency) ? CURRENCY_MINOR_DIGITS[currency] : 2;
    return amountMinor / 10 ** digits;
}

function toMinor(amount: number, currency: string): number {
    const digits = isCurrencyCode(currency) ? CURRENCY_MINOR_DIGITS[currency] : 2;
    return Math.round(amount * 10 ** digits);
}

/** Usa la cuenta del restaurante; si el token venció, lo renueva y reintenta una vez. */
export async function withSellerToken<T>(db: any, gateway: MercadoPagoGateway, accountId: string, run: (accessToken: string) => Promise<T>): Promise<T> {
    const account = await getRestoMercadoPagoAccount(db, accountId);
    if (!account) throw new DomainError('precondition_failed', 'Conecta tu cuenta de Mercado Pago en Ajustes.', { reason: 'mercadopago_not_connected' });
    try {
        return await run(account.mpAccessToken);
    } catch (error) {
        // Una terminal ocupada o un dato rechazado no se arreglan renovando la sesión.
        if (error instanceof MercadoPagoApiError && [404, 409, 422].includes(error.status)) throw error;
        const tokens = account.mpRefreshToken ? await gateway.refreshToken(account.mpRefreshToken) : null;
        if (!tokens) throw error;
        await updateRestoMercadoPagoTokens(db, account, tokens);
        return run(tokens.accessToken);
    }
}

function notificationUrl(paymentId: string): string | undefined {
    const base = (process.env.API_BASE_URL ?? '').trim().replace(/\/$/, '');
    // Mercado Pago solo acepta direcciones públicas; en local se confirma consultando.
    if (!base || isLocalHostname(new URL(base).hostname)) return undefined;
    return `${base}/api/resto/v1/public/mercadopago/webhook?payment=${paymentId}`;
}

// ── Enlace de pago ───────────────────────────────────────────────────────────

/**
 * Reserva el cobro (sin dinero todavía). Va en la transacción del command; la
 * llamada a Mercado Pago se hace después, para no retener bloqueos con la red.
 */
export async function requestPaymentLinkCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: PaymentLinkInput,
    terminalId: string | null = null,
): Promise<{ value: { paymentId: string }; events: DomainEventEnvelope[] }> {
    requirePermission(actor, 'payments:capture');
    return createPaymentLink(tx, context, location, input, actor.userId, null, terminalId);
}

/** `userId` null: lo pidió el propio cliente desde el seguimiento de su pedido. */
export async function createPaymentLink(
    tx: any,
    context: CommandContext,
    location: RestoLocationRow,
    input: ChargeInput,
    userId: string | null,
    guest: { guestKey: string; returnOrderId: string } | null = null,
    /** Con terminal, el cobro se envía a una Point en vez de generar un enlace. */
    terminalId: string | null = null,
): Promise<{ value: { paymentId: string }; events: DomainEventEnvelope[] }> {
    if (!await getRestoMercadoPagoAccount(tx, location.accountId)) {
        throw new DomainError('precondition_failed', 'Conecta tu cuenta de Mercado Pago en Ajustes.', { reason: 'mercadopago_not_connected' });
    }
    const charge = await lockChargeableOrders(tx, location, input, userId, guest?.guestKey ?? null);
    const { orders, amountMinor, tipMinor, tableName } = charge;
    const orderIds = charge.allocations.map((item) => item.orderId).sort();
    const now = context.now ?? new Date();

    // Si ya hay un enlace vigente por exactamente lo mismo, se reutiliza.
    for (const link of charge.items.length > 0 || terminalId ? [] : await pendingLinksFor(tx, orderIds, { forUpdate: true })) {
        const same = (await orderIdsOf(tx, link.id)).join() === orderIds.join();
        if (same && link.guestKey === (guest?.guestKey ?? null) && link.checkoutUrl && link.amountMinor === amountMinor && link.tipMinor === tipMinor && link.expiresAt && link.expiresAt.getTime() - now.getTime() > 5 * 60_000) {
            return { value: { paymentId: link.id }, events: [] };
        }
    }
    const cancelled = await cancelPendingLinks(tx, { ...context, locationId: location.id }, input.orderIds, guest ? { guestKey: guest.guestKey } : {});
    const [payment]: PaymentRow[] = await tx.insert(restoPayments).values({
        accountId: location.accountId,
        locationId: location.id,
        tableName,
        method: 'mercadopago',
        status: 'pending',
        amountMinor,
        tipMinor,
        tipUserId: charge.tipUserId,
        currency: orders[0].currency,
        expiresAt: new Date(now.getTime() + (terminalId ? TERMINAL_TTL_MS : guest ? GUEST_LINK_TTL_MS : PAYMENT_LINK_TTL_MS)),
        terminalId,
        guestKey: guest?.guestKey ?? null,
        returnOrderId: guest?.returnOrderId ?? null,
        createdByUserId: userId,
        createdAt: now,
        updatedAt: now,
    }).returning();
    await insertPaymentLines(tx, payment.id, charge);
    const events = [...cancelled, buildEvent(paymentRequestedV1, { ...context, locationId: location.id }, {
        aggregateId: payment.id,
        payload: { orderIds, amountMinor, tipMinor, currency: payment.currency },
    })];
    await writeOutbox(tx, events);
    return { value: { paymentId: payment.id }, events };
}

/** Pide el enlace a Mercado Pago si el cobro aún no lo tiene. Repetible sin duplicar. */
export async function ensureCheckoutUrl(db: any, gateway: MercadoPagoGateway, paymentId: string): Promise<void> {
    const [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1);
    if (payment?.terminalId) return ensureTerminalOrder(db, gateway, paymentId);
    if (!payment || payment.status !== 'pending' || payment.checkoutUrl) return;
    const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(eq(restoLocations.id, payment.locationId)).limit(1);
    const orderIds = await orderIdsOf(db, payment.id);
    const [order] = await db.select({ trackingToken: restoOrders.trackingToken }).from(restoOrders).where(eq(restoOrders.id, payment.returnOrderId ?? orderIds[0])).limit(1);
    const returnUrl = `${getMercadoPagoOperatorAppOrigin('resto').replace(/\/$/, '')}/${location.slug}/pedido/${order.trackingToken}`;
    try {
        const preference = await withSellerToken(db, gateway, payment.accountId, (accessToken) => gateway.createCheckoutPreference({
            externalReference: payment.id,
            title: payment.tableName ? `${location.name} · ${payment.tableName}` : location.name,
            amount: toMajor(payment.amountMinor + payment.tipMinor, payment.currency),
            currencyId: payment.currency,
            backUrls: { success: returnUrl, failure: returnUrl, pending: returnUrl },
            autoReturn: returnUrl.startsWith('https://'),
            notificationUrl: notificationUrl(payment.id),
            expiresAt: payment.expiresAt ?? undefined,
            metadata: { vertical: RESTO_VERTICAL, payment_id: payment.id },
            accessToken,
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }));
        const checkoutUrl = resolveMercadoPagoPreferenceCheckoutUrl(preference);
        if (!checkoutUrl) throw new Error('Mercado Pago no entregó un enlace de pago.');
        await db.update(restoPayments).set({ preferenceId: preference.id, checkoutUrl, updatedAt: new Date() })
            .where(and(eq(restoPayments.id, payment.id), eq(restoPayments.status, 'pending')));
    } catch (error) {
        await db.update(restoPayments).set({ status: 'failed', updatedAt: new Date() })
            .where(and(eq(restoPayments.id, payment.id), eq(restoPayments.status, 'pending')));
        if (error instanceof DomainError) throw error;
        console.error('[resto] no se pudo crear el enlace de Mercado Pago', error);
        throw new DomainError('conflict', 'Mercado Pago no pudo crear el cobro. Inténtalo de nuevo o cobra de otra forma.', { reason: 'mercadopago_unavailable' });
    }
}

/** Vence en Mercado Pago los enlaces anulados aquí. Si falla, el pago tardío queda marcado para revisar. */
export async function expireCancelledLinks(db: any, gateway: MercadoPagoGateway, paymentIds: string[]): Promise<void> {
    for (const id of paymentIds) {
        const [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.id, id)).limit(1);
        if (!payment?.preferenceId && !payment?.providerOrderId) continue;
        try {
            if (payment.providerOrderId) {
                await cancelTerminalCharge(db, gateway, payment, `point-cancel-${id}`);
                continue;
            }
            await withSellerToken(db, gateway, payment.accountId, (accessToken) => gateway.expireCheckoutPreference(payment.preferenceId as string, { accessToken }));
        } catch (error) {
            console.warn('[resto] no se pudo vencer un enlace de Mercado Pago', id, error);
        }
    }
}

// ── Confirmación ─────────────────────────────────────────────────────────────

type ProviderPayment = Record<string, unknown>;

/**
 * Aplica lo que dice Mercado Pago sobre un cobro. Se llama desde la notificación
 * y desde la consulta manual; repetirla no cambia nada. Solo se confía en datos
 * leídos directamente de Mercado Pago.
 */
export async function applyProviderPayment(
    db: any,
    paymentId: string,
    provider: ProviderPayment,
    correlationId: string,
): Promise<DomainEventEnvelope[]> {
    const status = String(provider.status ?? '');
    const providerRef = String(provider.id ?? '');
    if (!providerRef || String(provider.external_reference ?? '') !== paymentId) return [];

    return db.transaction(async (tx: any) => {
        const [peek]: PaymentRow[] = await tx.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1);
        if (!peek || peek.method !== 'mercadopago') return [];
        const orderIds = await orderIdsOf(tx, paymentId);
        const orders = await lockOrders(tx, peek.locationId, orderIds);
        const [payment]: PaymentRow[] = await tx.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1).for('update');
        const now = new Date();
        const context: CommandContext = {
            actor: { type: 'system' },
            vertical: RESTO_VERTICAL,
            businessId: payment.accountId,
            locationId: payment.locationId,
            correlationId,
            causationId: null,
            now,
        };

        if (status === 'refunded' || status === 'charged_back') {
            if (payment.status !== 'captured' || payment.providerRef !== providerRef) return [];
            const shift = await findOpenShift(tx, payment.locationId, 'share');
            const reason = status === 'refunded' ? 'Devuelto en Mercado Pago' : 'Contracargo en Mercado Pago';
            const event = await markRefunded(tx, context, payment, orderIds, { shiftId: shift?.id ?? null, userId: null, reason });
            await writeOutbox(tx, [event]);
            return [event];
        }
        // Rechazado o en proceso: el enlace sigue vivo y el cliente puede reintentar.
        if (status !== 'approved') return [];
        if (payment.status === 'captured' || payment.status === 'refunded') {
            if (payment.providerRef !== providerRef) {
                console.error('[resto] segundo pago de Mercado Pago para el mismo cobro', { paymentId, providerRef });
                await tx.update(restoPayments).set({ needsReview: true, updatedAt: now }).where(eq(restoPayments.id, paymentId));
            }
            return [];
        }
        const received = toMinor(Number(provider.transaction_amount), payment.currency);
        if (received !== payment.amountMinor + payment.tipMinor || String(provider.currency_id ?? '') !== payment.currency) {
            console.error('[resto] monto de Mercado Pago distinto al del cobro', { paymentId, providerRef });
            return [];
        }

        // El dinero ya entró: se registra siempre. Si la cuenta ya estaba pagada o
        // el pedido anulado, queda marcado para que el dueño lo revise.
        const allocated: Array<{ orderId: string; amountMinor: number }> = await tx.select({ orderId: restoPaymentOrders.orderId, amountMinor: restoPaymentOrders.amountMinor })
            .from(restoPaymentOrders).where(eq(restoPaymentOrders.paymentId, paymentId));
        const needsReview = orders.some((order) => order.paidAt || order.status === 'cancelled'
            || (allocated.find((item) => item.orderId === order.id)?.amountMinor ?? 0) > dueOf(order));
        const shift = await findOpenShift(tx, payment.locationId, 'share');
        await tx.update(restoPayments).set({
            status: 'captured',
            providerRef,
            shiftId: shift?.id ?? null,
            needsReview,
            capturedAt: now,
            updatedAt: now,
        }).where(eq(restoPayments.id, paymentId));
        await refreshPaid(tx, orderIds, now);
        const others = await cancelExcessLinks(tx, context, orderIds);
        const [location]: RestoLocationRow[] = await tx.select().from(restoLocations).where(eq(restoLocations.id, payment.locationId)).limit(1);
        const events: DomainEventEnvelope[] = [...others, buildEvent(paymentCapturedV1, context, {
            aggregateId: paymentId,
            payload: {
                orderIds,
                method: 'mercadopago',
                amountMinor: payment.amountMinor,
                tipMinor: payment.tipMinor,
                currency: payment.currency,
                shiftId: shift?.id ?? null,
                needsReview,
            },
        }), ...await closeSettledCounterOrders(tx, context, location, orderIds)];
        await writeOutbox(tx, events);
        return events;
    });
}

/** Pregunta a Mercado Pago por un cobro. Cubre el caso en que la notificación no llegó. */
export async function syncPayment(db: any, gateway: MercadoPagoGateway, paymentId: string, correlationId: string): Promise<DomainEventEnvelope[]> {
    const [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.id, paymentId)).limit(1);
    if (!payment || payment.method !== 'mercadopago') return [];
    if (payment.status !== 'pending' && payment.status !== 'captured') return [];
    if (payment.providerOrderId) return syncPointPayment(db, gateway, payment, correlationId);
    if (!payment.preferenceId) return [];
    const found = await withSellerToken(db, gateway, payment.accountId, async (accessToken) => (payment.providerRef
        ? [await gateway.getPaymentById(payment.providerRef, { accessToken })]
        : gateway.searchPaymentsByExternalReference(payment.id, { accessToken })));
    const approved = found.find((item) => item.status === 'approved') ?? found[0];
    return approved ? applyProviderPayment(db, payment.id, approved, correlationId) : [];
}

/** Antes de cobrar de otra forma: ¿alguien ya pagó el enlace? Un fallo de red no frena la caja. */
export async function syncPendingLinks(db: any, gateway: MercadoPagoGateway, locationId: string, orderIds: string[], correlationId: string): Promise<DomainEventEnvelope[]> {
    const events: DomainEventEnvelope[] = [];
    for (const link of await pendingLinksFor(db, orderIds)) {
        if (link.locationId !== locationId) continue;
        try {
            events.push(...await syncPayment(db, gateway, link.id, correlationId));
        } catch (error) {
            console.warn('[resto] no se pudo consultar un enlace de Mercado Pago', link.id, error);
        }
    }
    return events;
}

/** Notificación de Mercado Pago (firma ya verificada): vuelve a leer el pago con la cuenta del local. */
export async function handleProviderNotification(
    db: any,
    gateway: MercadoPagoGateway,
    input: { paymentId: string; providerPaymentId: string; correlationId: string },
): Promise<DomainEventEnvelope[]> {
    const [payment]: PaymentRow[] = await db.select().from(restoPayments).where(eq(restoPayments.id, input.paymentId)).limit(1);
    if (!payment) return [];
    const provider = await withSellerToken(db, gateway, payment.accountId, (accessToken) =>
        gateway.getPaymentById(input.providerPaymentId, { accessToken }));
    return applyProviderPayment(db, payment.id, provider, input.correlationId);
}

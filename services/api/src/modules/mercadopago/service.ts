import { logger } from '@simple/logger';
import { fetchExternal } from '../../lib/fetch-external.js';
import crypto from 'node:crypto';

const MERCADO_PAGO_API_BASE = 'https://api.mercadopago.com';

type MercadoPagoRequestOptions = {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH';
    headers?: Record<string, string>;
    signal?: AbortSignal;
    body?: unknown;
    idempotencyKey?: string;
    accessToken?: string;
};

type MercadoPagoPreferenceResponse = {
    id: string;
    init_point?: string | null;
    sandbox_init_point?: string | null;
};

type MercadoPagoPreapprovalResponse = {
    id: string;
    init_point?: string | null;
    status?: string | null;
};

type MercadoPagoPaymentResponse = Record<string, unknown>;
type MercadoPagoSubscriptionResponse = Record<string, unknown>;

function asString(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function getRawAccessToken(): string {
    return asString(process.env.MERCADO_PAGO_ACCESS_TOKEN);
}

function isProductionTokenBlockedInDevelopment(): boolean {
    const token = getRawAccessToken();
    return process.env.NODE_ENV !== 'production'
        && token.length > 0
        && !token.startsWith('TEST-')
        && process.env.MERCADO_PAGO_ALLOW_PRODUCTION_TOKEN_IN_DEV !== 'true';
}

function getAccessToken(): string {
    if (isProductionTokenBlockedInDevelopment()) return '';
    return getRawAccessToken();
}

function getHeaders(idempotencyKey?: string): HeadersInit {
    const accessToken = getAccessToken();
    if (!accessToken) {
        throw new Error('Mercado Pago no está configurado. Falta MERCADO_PAGO_ACCESS_TOKEN.');
    }

    return {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
    };
}

function extractErrorMessage(payload: unknown, status: number): string {
    if (payload && typeof payload === 'object') {
        const asRecord = payload as Record<string, unknown>;
        const cause = Array.isArray(asRecord.cause) ? asRecord.cause[0] : null;
        if (cause && typeof cause === 'object') {
            const description = asString((cause as Record<string, unknown>).description);
            if (description) return description;
        }

        const message = asString(asRecord.message) || asString(asRecord.error);
        if (message) return message;
    }

    return `Mercado Pago respondió con estado ${status}.`;
}

/** Respuesta de error de Mercado Pago, con su código para decidir qué hacer. */
export class MercadoPagoApiError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = 'MercadoPagoApiError';
    }
}

export async function requestMercadoPago<T>(path: string, options: MercadoPagoRequestOptions): Promise<T> {
    const token = options.accessToken ?? getAccessToken();
    if (!token) {
        throw new Error('Mercado Pago no está configurado. Falta MERCADO_PAGO_ACCESS_TOKEN.');
    }
    const headers: HeadersInit = {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.idempotencyKey ? { 'X-Idempotency-Key': options.idempotencyKey } : {}),
        ...options.headers,
    };
    const response = await fetchExternal(`${MERCADO_PAGO_API_BASE}${path}`, {
        method: options.method,
        headers,
        body: options.body == null ? undefined : JSON.stringify(options.body),
        signal: options.signal,
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
        throw new MercadoPagoApiError(extractErrorMessage(payload, response.status), response.status);
    }

    return payload as T;
}

export function isMercadoPagoConfigured(): boolean {
    return getAccessToken().length > 0;
}

export type MercadoPagoAccessTokenMode = 'production' | 'test' | 'missing';

export function getMercadoPagoAccessTokenMode(): MercadoPagoAccessTokenMode {
    const token = getRawAccessToken();
    if (!token) return 'missing';
    if (token.startsWith('TEST-')) return 'test';
    if (token.startsWith('APP_USR-')) return 'production';
    return 'production';
}

export function getMercadoPagoPaymentsWebhookUrl(): string | undefined {
    const base = asString(process.env.API_BASE_URL);
    if (!base) return undefined;
    try {
        const url = new URL('/api/payments/mercadopago/webhook', base.endsWith('/') ? base : `${base}/`);
        if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
            return undefined;
        }
        return url.toString();
    } catch {
        return undefined;
    }
}

export async function createCheckoutPreference(input: {
    externalReference: string;
    title: string;
    description?: string;
    amount: number;
    currencyId: string;
    /** Opcional: quien paga puede ser anónimo (p. ej. la cuenta de una mesa). */
    payerEmail?: string;
    payerName?: string;
    backUrls: {
        success: string;
        failure: string;
        pending: string;
    };
    metadata?: Record<string, unknown>;
    accessToken?: string; // professional's / organizer's own MP token
    /** URL que Mercado Pago notifica cuando cambia el estado del pago (IPN). Debe ser HTTPS en producción. */
    notificationUrl?: string;
    signal?: AbortSignal;
    /** El enlace deja de aceptar pagos en este momento. */
    expiresAt?: Date;
    /** Volver solo al sitio tras pagar. Mercado Pago lo rechaza si la URL no es HTTPS. */
    autoReturn?: boolean;
}): Promise<{ id: string; initPoint: string | null; sandboxInitPoint: string | null }> {
    const idempotencyKey = input.externalReference;
    const headers: HeadersInit = input.accessToken
        ? { Accept: 'application/json', Authorization: `Bearer ${input.accessToken}`, 'Content-Type': 'application/json', ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}) }
        : getHeaders(idempotencyKey);

    const response = await fetchExternal(`${MERCADO_PAGO_API_BASE}/checkout/preferences`, {
        method: 'POST',
        signal: input.signal,
        headers,
        body: JSON.stringify({
            items: [
                {
                    title: input.title,
                    description: input.description ?? input.title,
                    quantity: 1,
                    currency_id: input.currencyId,
                    unit_price: input.amount,
                },
            ],
            ...(input.payerEmail ? { payer: { email: input.payerEmail, name: input.payerName } } : {}),
            back_urls: input.backUrls,
            ...(input.autoReturn === false ? {} : { auto_return: 'approved' }),
            external_reference: input.externalReference,
            metadata: input.metadata ?? {},
            ...(input.notificationUrl ? { notification_url: input.notificationUrl } : {}),
            ...(input.expiresAt ? { expires: true, expiration_date_to: input.expiresAt.toISOString() } : {}),
        }),
    });

    const responsePayload = await response.json().catch(() => null);
    if (!response.ok) {
        throw new Error(extractErrorMessage(responsePayload, response.status));
    }
    const payload = responsePayload as MercadoPagoPreferenceResponse;

    return {
        id: payload.id,
        initPoint: payload.init_point ?? null,
        sandboxInitPoint: payload.sandbox_init_point ?? null,
    };
}

export async function getPaymentById(
    paymentId: string,
    options?: { accessToken?: string }
): Promise<MercadoPagoPaymentResponse> {
    return requestMercadoPago<MercadoPagoPaymentResponse>(`/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        accessToken: options?.accessToken,
    });
}

/** Pagos asociados a una referencia propia; sirve para detectar avisos que nunca llegaron. */
export async function searchPaymentsByExternalReference(
    externalReference: string,
    accessToken: string,
): Promise<MercadoPagoPaymentResponse[]> {
    const payload = await requestMercadoPago<{ results?: MercadoPagoPaymentResponse[] }>(
        `/v1/payments/search?external_reference=${encodeURIComponent(externalReference)}&sort=date_created&criteria=desc`,
        { method: 'GET', accessToken },
    );
    return Array.isArray(payload.results) ? payload.results : [];
}

/** Vence un enlace de pago ya creado para que nadie más pueda pagarlo. */
export async function expireCheckoutPreference(preferenceId: string, options?: { accessToken?: string }): Promise<void> {
    await requestMercadoPago(`/checkout/preferences/${encodeURIComponent(preferenceId)}`, {
        method: 'PUT',
        accessToken: options?.accessToken,
        body: { expires: true, expiration_date_to: new Date().toISOString() },
    });
}

/** Solo en local: Mercado Pago de prueba exige que pague la cuenta compradora de prueba. */
function testPayerEmailOverride(): string | null {
    if (process.env.NODE_ENV === 'production') return null;
    return asString(process.env.MERCADO_PAGO_TEST_PAYER_EMAIL) || null;
}

export async function createPreapproval(input: {
    externalReference: string;
    reason: string;
    amount: number;
    currencyId: string;
    payerEmail: string;
    backUrl: string;
    billingCycle?: 'monthly' | 'annual';
    /** Primer cobro diferido (p. ej. al terminar lo ya pagado de otro plan). */
    startDate?: Date | null;
}): Promise<{ id: string; initPoint: string | null; status: string | null }> {
    const payload = await requestMercadoPago<MercadoPagoPreapprovalResponse>('/preapproval', {
        method: 'POST',
        idempotencyKey: input.externalReference,
        body: {
            reason: input.reason,
            external_reference: input.externalReference,
            payer_email: testPayerEmailOverride() ?? input.payerEmail,
            back_url: input.backUrl,
            status: 'pending',
            auto_recurring: {
                frequency: input.billingCycle === 'annual' ? 12 : 1,
                frequency_type: 'months',
                transaction_amount: input.amount,
                currency_id: input.currencyId,
                ...(input.startDate ? { start_date: input.startDate.toISOString() } : {}),
            },
        },
    });

    return {
        id: payload.id,
        initPoint: payload.init_point ?? null,
        status: payload.status ?? null,
    };
}

export async function getPreapprovalById(preapprovalId: string): Promise<MercadoPagoSubscriptionResponse> {
    return requestMercadoPago<MercadoPagoSubscriptionResponse>(`/preapproval/${encodeURIComponent(preapprovalId)}`, {
        method: 'GET',
    });
}

export async function updatePreapprovalRecurringAmount(input: {
    preapprovalId: string;
    amount: number;
    currencyId: string;
}): Promise<void> {
    await requestMercadoPago(`/preapproval/${encodeURIComponent(input.preapprovalId)}`, {
        method: 'PUT',
        body: {
            auto_recurring: {
                transaction_amount: input.amount,
                currency_id: input.currencyId,
            },
        },
    });
}

export async function cancelPreapproval(preapprovalId: string): Promise<void> {
    await requestMercadoPago(`/preapproval/${encodeURIComponent(preapprovalId)}`, {
        method: 'PUT',
        body: { status: 'cancelled' },
    });
}

/**
 * Reembolsa un pago de Mercado Pago.
 * - Sin `amount` → reembolso total.
 * - Con `amount` → reembolso parcial (en la misma moneda del pago).
 * Idempotente: MP soporta `X-Idempotency-Key`.
 */
export async function refundPayment(input: {
    paymentId: string;
    amount?: number;
    idempotencyKey?: string;
    accessToken?: string;
}): Promise<Record<string, unknown>> {
    const body: Record<string, unknown> | undefined =
        typeof input.amount === 'number' ? { amount: input.amount } : undefined;
    return requestMercadoPago<Record<string, unknown>>(
        `/v1/payments/${encodeURIComponent(input.paymentId)}/refunds`,
        {
            method: 'POST',
            idempotencyKey: input.idempotencyKey ?? `refund:${input.paymentId}`,
            body: body as unknown,
            accessToken: input.accessToken,
        }
    );
}

export type MercadoPagoWebhookSignatureResult = true | false | 'unsigned';

/**
 * Verifica la firma del webhook de Mercado Pago.
 *
 * Documentación: https://www.mercadopago.cl/developers/es/docs/your-integrations/notifications/webhooks
 *
 * - Producción sin `MERCADO_PAGO_WEBHOOK_SECRET` → `false` (rechazar webhook).
 * - Desarrollo sin secret → `'unsigned'` solo si `MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED=true`.
 */
export function verifyMercadoPagoWebhookSignature(input: {
    xSignature: string | null | undefined;
    xRequestId: string | null | undefined;
    dataId: string | null | undefined;
}): MercadoPagoWebhookSignatureResult {
    const secret = asString(process.env.MERCADO_PAGO_WEBHOOK_SECRET);
    if (!secret) {
        if (process.env.NODE_ENV === 'production') {
            return false;
        }
        if (process.env.MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED === 'true') {
            return 'unsigned';
        }
        return false;
    }

    return verifyMercadoPagoWebhookSignatureWithSecret(secret, input);
}

export function verifyMercadoPagoWebhookSignatureWithSecret(
    secret: string,
    input: {
        xSignature: string | null | undefined;
        xRequestId: string | null | undefined;
        dataId: string | null | undefined;
    },
): true | false {
    const sig = asString(input.xSignature);
    const reqId = asString(input.xRequestId);
    const dataId = asString(input.dataId);
    if (!sig || !reqId || !dataId) return false;

    const parts = sig.split(',').map((p) => p.trim());
    const partsMap = new Map<string, string>();
    for (const p of parts) {
        const i = p.indexOf('=');
        if (i <= 0) continue;
        partsMap.set(p.slice(0, i), p.slice(i + 1));
    }
    const ts = partsMap.get('ts');
    const v1 = partsMap.get('v1');
    if (!ts || !v1) return false;

    const manifest = `id:${dataId};request-id:${reqId};ts:${ts};`;
    const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');

    if (expected.length !== v1.length) return false;
    try {
        return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(v1, 'hex'));
    } catch {
        return false;
    }
}

export function warnMercadoPagoWebhookSecretAtStartup(): void {
    if (isProductionTokenBlockedInDevelopment()) {
        const fallbackEnabled = process.env.MERCADO_PAGO_DEV_CHECKOUT_FALLBACK !== 'false';
        logger.warn(
            '[mercadopago] Token de producción ignorado en desarrollo. '
            + (fallbackEnabled
                ? 'Se usará el checkout local simulado. '
                : 'Checkout deshabilitado por MERCADO_PAGO_DEV_CHECKOUT_FALLBACK=false. ')
            + 'Para permitir uso real desde desarrollo, define MERCADO_PAGO_ALLOW_PRODUCTION_TOKEN_IN_DEV=true.',
        );
        return;
    }

    const tokenMode = getMercadoPagoAccessTokenMode();
    if (!isMercadoPagoConfigured()) {
        logger.warn('[mercadopago] Sin MERCADO_PAGO_ACCESS_TOKEN. Checkout deshabilitado.');
        return;
    }

    if (process.env.NODE_ENV === 'production' && tokenMode === 'test') {
        logger.error(
            '[mercadopago] CRÍTICO: token TEST en producción. Usa credenciales live (APP_USR-...) en MERCADO_PAGO_ACCESS_TOKEN.',
        );
    } else if (tokenMode === 'production') {
        logger.info('[mercadopago] Token de producción detectado (APP_USR).');
    }

    void logMercadoPagoAccountOwner();

    const webhookSecret = asString(process.env.MERCADO_PAGO_WEBHOOK_SECRET);
    if (process.env.NODE_ENV === 'production' && !webhookSecret) {
        logger.error(
            '[mercadopago] CRÍTICO: NODE_ENV=production sin MERCADO_PAGO_WEBHOOK_SECRET. '
            + 'Configura el webhook en developers.mercadopago.cl → /api/payments/mercadopago/webhook',
        );
    } else if (!webhookSecret) {
        logger.warn(
            '[mercadopago] Sin MERCADO_PAGO_WEBHOOK_SECRET. '
            + 'En local puedes usar MERCADO_PAGO_WEBHOOK_ALLOW_UNSIGNED=true o configurar el secret del panel MP.',
        );
    }

    if (process.env.NODE_ENV === 'production' && !getMercadoPagoPaymentsWebhookUrl()) {
        logger.error(
            '[mercadopago] CRÍTICO: API_BASE_URL debe ser HTTPS en producción para notificaciones de pago.',
        );
    }
}

/** Deja en el registro a qué cuenta de Mercado Pago llegan los cobros (solo nombre e ID, nunca el token). */
async function logMercadoPagoAccountOwner(): Promise<void> {
    const token = asString(process.env.MERCADO_PAGO_ACCESS_TOKEN);
    if (!token) return;
    try {
        const res = await fetch('https://api.mercadopago.com/users/me', {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
            signal: AbortSignal.timeout(5_000),
        });
        if (!res.ok) {
            logger.error(`[mercadopago] No se pudo identificar la cuenta del token (HTTP ${res.status}).`);
            return;
        }
        const me = await res.json() as { id?: number; nickname?: string; first_name?: string; last_name?: string };
        const name = [me.first_name, me.last_name].filter(Boolean).join(' ');
        logger.info(`[mercadopago] Cobros a la cuenta: ${me.nickname ?? '?'} (${name || 'sin nombre'}), id ${me.id ?? '?'}.`);
    } catch (error) {
        logger.error('[mercadopago] No se pudo identificar la cuenta del token:', error);
    }
}

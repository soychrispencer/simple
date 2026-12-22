import { CURRENCY_MINOR_DIGITS, isCurrencyCode } from '@simple/utils';

/**
 * Cliente de Uber Direct. Solo conoce la API de Uber: las credenciales llegan de
 * quien llama, porque son del negocio y no de Simple.
 * Referencia: https://developer.uber.com/docs/deliveries/api-reference/daas
 */
const AUTH_URL = 'https://auth.uber.com/oauth/v2/token';
const API_URL = 'https://api.uber.com/v1/customers';
const REQUEST_TIMEOUT_MS = 12_000;

export type UberDirectAddress = { street: string; unit: string | null; city: string; state: string; zip: string | null; country: string };
export type UberDirectAuth = { customerId: string; accessToken: string };
export type UberDirectToken = { accessToken: string; expiresAt: Date };

export type UberDirectQuote = {
    id: string;
    feeMinor: number;
    currency: string;
    expiresAt: Date;
    etaMinutes: number | null;
};

/** Estados que informa Uber sobre una entrega. */
export const UBER_DELIVERY_STATUSES = ['pending', 'pickup', 'pickup_complete', 'dropoff', 'delivered', 'canceled', 'returned'] as const;
export type UberDeliveryStatus = (typeof UBER_DELIVERY_STATUSES)[number];

export type UberDirectDelivery = {
    id: string;
    externalId: string | null;
    /** null = un estado que no conocemos: se conserva el anterior. */
    status: UberDeliveryStatus | null;
    feeMinor: number | null;
    trackingUrl: string | null;
    courier: { name: string | null; phone: string | null; vehicle: string | null } | null;
    dropoffEta: Date | null;
    liveMode: boolean | null;
    updatedAt: Date | null;
};

export type UberDirectDeliveryInput = {
    quoteId: string;
    idempotencyKey: string;
    externalId: string;
    reference: string;
    pickup: { name: string; phone: string; address: UberDirectAddress; notes: string | null };
    dropoff: { name: string; phone: string; address: UberDirectAddress; notes: string | null };
    items: Array<{ name: string; quantity: number; unitPriceMinor: number }>;
    totalMinor: number;
    currency: string;
    /** Repartidor simulado de Uber; solo con credenciales de prueba. */
    simulateCourier: boolean;
};

/** Error de Uber. `ambiguous`: no se sabe si la operación alcanzó a ejecutarse. */
export class UberDirectError extends Error {
    constructor(
        message: string,
        readonly status: number,
        readonly code: string | null,
    ) {
        super(message);
        this.name = 'UberDirectError';
    }

    get ambiguous(): boolean {
        return this.status === 0 || this.status === 408 || this.status === 409 || this.status >= 500;
    }
}

const digitsOf = (currency: string) => (isCurrencyCode(currency) ? CURRENCY_MINOR_DIGITS[currency] : 2);

/** Uber expresa todo monto en 1/100 de la moneda, incluso en las que no usan decimales. */
export function toUberAmount(amountMinor: number, currency: string): number {
    return Math.round(amountMinor * 10 ** (2 - digitsOf(currency)));
}

/**
 * Redondea hacia arriba para no cobrar menos que Uber. La documentación no muestra
 * ejemplos en pesos chilenos: si el monto resulta inverosímil para una moneda sin
 * decimales, se rechaza en vez de cobrar cien veces menos.
 */
export function fromUberAmount(amount: unknown, currency: string): number {
    const value = Number(amount);
    if (!Number.isInteger(value) || value < 0) throw new UberDirectError('Uber Direct devolvió un monto inválido.', 502, 'invalid_fee');
    const digits = digitsOf(currency);
    const minor = Math.ceil(value / 10 ** (2 - digits));
    if (digits === 0 && value > 0 && minor < 300) {
        throw new UberDirectError(`Monto inverosímil de Uber Direct: ${value} ${currency}.`, 502, 'implausible_fee');
    }
    return minor;
}

/** Uber recibe la dirección como texto JSON. El mismo formato en la cotización y en la entrega. */
export function formatUberAddress(address: UberDirectAddress): string {
    return JSON.stringify({
        street_address: [address.street, ...(address.unit ? [address.unit] : [])],
        city: address.city,
        state: address.state,
        zip_code: address.zip ?? '',
        country: address.country,
    });
}

async function send(url: string, init: RequestInit): Promise<any> {
    let response: Response;
    try {
        response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (error) {
        throw new UberDirectError(error instanceof Error ? error.message : 'Sin respuesta de Uber Direct.', 0, 'network');
    }
    const body = await response.json().catch(() => null) as any;
    if (!response.ok) {
        const code = body?.code ?? body?.error ?? null;
        throw new UberDirectError(String(body?.message ?? body?.error_description ?? `Uber Direct respondió ${response.status}.`), response.status, code ? String(code) : null);
    }
    if (!body || typeof body !== 'object') throw new UberDirectError('Uber Direct respondió sin datos.', 502, 'empty_response');
    return body;
}

function call(auth: UberDirectAuth, method: 'GET' | 'POST', path: string, body?: unknown): Promise<any> {
    return send(`${API_URL}/${encodeURIComponent(auth.customerId)}${path}`, {
        method,
        headers: { Authorization: `Bearer ${auth.accessToken}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
}

export async function requestUberDirectToken(clientId: string, clientSecret: string): Promise<UberDirectToken> {
    const body = await send(AUTH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials', scope: 'eats.deliveries' }),
    });
    if (!body.access_token) throw new UberDirectError('Uber Direct no entregó un token.', 502, 'empty_token');
    return { accessToken: String(body.access_token), expiresAt: new Date(Date.now() + (Number(body.expires_in) || 3600) * 1000) };
}

/** Lectura mínima para comprobar que el Customer ID corresponde a las credenciales. */
export async function verifyUberDirectCustomer(auth: UberDirectAuth): Promise<void> {
    await call(auth, 'GET', '/deliveries?limit=1');
}

const parseDate = (value: unknown): Date | null => {
    const date = value ? new Date(String(value)) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
};
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);

export async function createUberDirectQuote(
    auth: UberDirectAuth,
    input: { pickup: UberDirectAddress; dropoff: UberDirectAddress; pickupPhone: string; dropoffPhone: string },
): Promise<UberDirectQuote> {
    const body = await call(auth, 'POST', '/delivery_quotes', {
        pickup_address: formatUberAddress(input.pickup),
        dropoff_address: formatUberAddress(input.dropoff),
        pickup_phone_number: input.pickupPhone,
        dropoff_phone_number: input.dropoffPhone,
    });
    const currency = String(body.currency_type ?? body.currency ?? '').toUpperCase();
    if (!body.id || currency.length !== 3) throw new UberDirectError('Uber Direct devolvió una cotización incompleta.', 502, 'invalid_quote');
    const duration = Number(body.duration);
    return {
        id: String(body.id),
        feeMinor: fromUberAmount(body.fee, currency),
        currency,
        expiresAt: parseDate(body.expires) ?? new Date(Date.now() + 15 * 60_000),
        etaMinutes: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : null,
    };
}

export function parseUberDirectDelivery(body: any): UberDirectDelivery {
    if (!body?.id) throw new UberDirectError('Uber Direct devolvió una entrega sin identificador.', 502, 'invalid_delivery');
    const currency = String(body.currency ?? '').toUpperCase();
    let feeMinor: number | null = null;
    try {
        feeMinor = currency && body.fee !== undefined ? fromUberAmount(body.fee, currency) : null;
    } catch {
        // El monto es informativo a esta altura: la entrega ya existe.
    }
    const status = String(body.status ?? '');
    const trackingUrl = text(body.tracking_url);
    return {
        id: String(body.id),
        externalId: text(body.external_id),
        status: (UBER_DELIVERY_STATUSES as readonly string[]).includes(status) ? status as UberDeliveryStatus : null,
        feeMinor,
        trackingUrl: trackingUrl?.startsWith('https://') ? trackingUrl : null,
        courier: body.courier ? { name: text(body.courier.name), phone: text(body.courier.phone_number), vehicle: text(body.courier.vehicle_type) } : null,
        dropoffEta: parseDate(body.dropoff_eta),
        liveMode: typeof body.live_mode === 'boolean' ? body.live_mode : null,
        updatedAt: parseDate(body.updated),
    };
}

export async function createUberDirectDelivery(auth: UberDirectAuth, input: UberDirectDeliveryInput): Promise<UberDirectDelivery> {
    return parseUberDirectDelivery(await call(auth, 'POST', '/deliveries', {
        quote_id: input.quoteId,
        idempotency_key: input.idempotencyKey,
        external_id: input.externalId,
        manifest_reference: input.reference,
        manifest_total_value: toUberAmount(input.totalMinor, input.currency),
        manifest_items: input.items.map((item) => ({
            name: item.name,
            quantity: item.quantity,
            size: 'small',
            price: toUberAmount(item.unitPriceMinor, input.currency),
        })),
        pickup_name: input.pickup.name,
        pickup_address: formatUberAddress(input.pickup.address),
        pickup_phone_number: input.pickup.phone,
        ...(input.pickup.notes ? { pickup_notes: input.pickup.notes } : {}),
        dropoff_name: input.dropoff.name,
        dropoff_address: formatUberAddress(input.dropoff.address),
        dropoff_phone_number: input.dropoff.phone,
        ...(input.dropoff.notes ? { dropoff_notes: input.dropoff.notes } : {}),
        deliverable_action: 'deliverable_action_meet_at_door',
        undeliverable_action: 'return',
        ...(input.simulateCourier ? { test_specifications: { robo_courier_specification: { mode: 'auto' } } } : {}),
    }));
}

export async function getUberDirectDelivery(auth: UberDirectAuth, deliveryId: string): Promise<UberDirectDelivery> {
    return parseUberDirectDelivery(await call(auth, 'GET', `/deliveries/${encodeURIComponent(deliveryId)}`));
}

export async function cancelUberDirectDelivery(auth: UberDirectAuth, deliveryId: string): Promise<void> {
    await call(auth, 'POST', `/deliveries/${encodeURIComponent(deliveryId)}/cancel`, {});
}

/** Se inyecta para poder probar sin red. */
export type UberDirectGateway = {
    requestToken: typeof requestUberDirectToken;
    verifyCustomer: typeof verifyUberDirectCustomer;
    createQuote: typeof createUberDirectQuote;
    createDelivery: typeof createUberDirectDelivery;
    getDelivery: typeof getUberDirectDelivery;
    cancelDelivery: typeof cancelUberDirectDelivery;
};

export const uberDirectGateway: UberDirectGateway = {
    requestToken: requestUberDirectToken,
    verifyCustomer: verifyUberDirectCustomer,
    createQuote: createUberDirectQuote,
    createDelivery: createUberDirectDelivery,
    getDelivery: getUberDirectDelivery,
    cancelDelivery: cancelUberDirectDelivery,
};

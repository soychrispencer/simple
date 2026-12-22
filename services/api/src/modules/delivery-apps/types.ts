import { CURRENCY_MINOR_DIGITS, isCurrencyCode } from '@simple/utils';

/** Pedido de una app de delivery, ya traducido. Los montos vienen en la unidad mínima de su moneda. */
export type ExternalOrder = {
    externalId: string;
    storeId: string;
    /** El número que ven el cliente y el repartidor. */
    displayId: string;
    state: 'new' | 'accepted' | 'cancelled' | 'finished';
    customerName: string | null;
    note: string | null;
    currency: string | null;
    items: ExternalItem[];
    subtotalMinor: number;
    /** Solo la rebaja que asume el restaurante. */
    discountMinor: number;
    placedAt: Date;
    /** Programado para más tarde. */
    readyFor: Date | null;
};
export type ExternalItem = {
    /** Código del producto en la app; sirve si es el nuestro. */
    reference: string | null;
    name: string;
    note: string | null;
    quantity: number;
    basePriceMinor: number;
    /** Con las opciones elegidas. */
    unitPriceMinor: number;
    modifiers: Array<{ group: string; option: string; priceDeltaMinor: number }>;
};
export type AppToken = { accessToken: string; expiresAt: Date };

/** `base` cambia por país en Rappi. */
export type DeliveryAppGateway = {
    login: (clientId: string, clientSecret: string) => Promise<AppToken>;
    /** Comprueba que las credenciales alcanzan la tienda. Devuelve su nombre si la app lo informa. */
    verifyStore: (token: string, storeId: string) => Promise<string | null>;
    /** Pedidos por tomar, en las apps que se consultan. */
    listNew?: (token: string, storeId: string, currency: string) => Promise<ExternalOrder[]>;
    getOrder?: (token: string, orderId: string) => Promise<ExternalOrder>;
    accept: (token: string, orderId: string, prepMinutes: number, reference: string) => Promise<void>;
    reject: (token: string, orderId: string, reason: string) => Promise<void>;
    /** Sin esto, un pedido ya tomado solo se cancela en la app. */
    cancel?: (token: string, orderId: string, reason: string) => Promise<void>;
    ready?: (token: string, orderId: string) => Promise<void>;
    /** Registra el aviso de cancelación y devuelve la clave con que vendrá firmado. */
    subscribe?: (token: string, storeId: string, url: string) => Promise<string>;
};

export class DeliveryAppError extends Error {
    constructor(message: string, readonly status: number) {
        super(message);
        this.name = 'DeliveryAppError';
    }

    /** No se sabe si alcanzó a ejecutarse, o conviene insistir. */
    get transient(): boolean {
        return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500;
    }
}

export const minorDigits = (currency: string | null) => (currency && isCurrencyCode(currency) ? CURRENCY_MINOR_DIGITS[currency] : 2);
export const textOf = (value: unknown, max: number): string | null => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
export const listOf = (value: unknown): any[] => (Array.isArray(value) ? value : []);

/** `body` null cuando la respuesta no trae contenido. */
export async function sendJson(url: string, init: { method: string; headers?: Record<string, string>; json?: unknown; form?: Record<string, string> }): Promise<any> {
    let response: Response;
    try {
        response = await fetch(url, {
            method: init.method,
            headers: { ...(init.json === undefined ? {} : { 'Content-Type': 'application/json' }), ...init.headers },
            body: init.form ? new URLSearchParams(init.form) : init.json === undefined ? undefined : JSON.stringify(init.json),
            signal: AbortSignal.timeout(12_000),
        });
    } catch (error) {
        throw new DeliveryAppError(error instanceof Error ? error.message : 'Sin respuesta.', 0);
    }
    const body: any = await response.json().catch(() => null);
    if (!response.ok) throw new DeliveryAppError(String(body?.message ?? body?.error_description ?? `Respondió ${response.status}.`).slice(0, 200), response.status);
    return body;
}

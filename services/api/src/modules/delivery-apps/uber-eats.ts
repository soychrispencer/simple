import { createHmac, timingSafeEqual } from 'node:crypto';
import { DeliveryAppError, listOf, minorDigits, sendJson, textOf, type DeliveryAppGateway, type ExternalOrder } from './types.js';

/**
 * Uber Eats Marketplace. https://developer.uber.com/docs/eats
 * Uber no tiene una llamada para avisar "listo" confirmada en su documentación: no se inventa.
 */
const API = 'https://api.uber.com';
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const order = (id: string) => `${API}/v1/eats/orders/${encodeURIComponent(id)}`;

/**
 * Uber describe `amount` como "la menor unidad de la moneda" sin ejemplos en monedas
 * sin decimales, y en Uber Direct usa centésimos incluso para pesos chilenos. Lo que
 * decide es el texto que acompaña al monto; sin él, se usan centésimos.
 */
export function uberMinor(money: any, currency: string | null): number {
    const amount = Number(money?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    if (minorDigits(currency) !== 0) return Math.round(amount);
    const shown = Number(String(money?.formatted_amount ?? '').replace(/[.,]\d{1,2}$/, '').replace(/\D/g, ''));
    return shown === amount ? amount : Math.round(amount / 100);
}

const STATES: Record<string, ExternalOrder['state']> = { CREATED: 'new', ACCEPTED: 'accepted', DENIED: 'cancelled', CANCELED: 'cancelled', FINISHED: 'finished' };
const SCHEDULED_AHEAD_MS = 60 * 60_000;

export function parseUberOrder(raw: any): ExternalOrder {
    const charges = raw?.payment?.charges ?? {};
    const currency = textOf(charges.sub_total?.currency_code ?? charges.total?.currency_code, 3);
    const minor = (money: any) => uberMinor(money, currency);
    const items = listOf(raw?.cart?.items).map((item) => {
        const unit = minor(item.price?.unit_price);
        return {
            reference: textOf(item.external_data ?? item.id, 120),
            name: textOf(item.title, 120) ?? 'Producto',
            note: textOf(item.special_instructions, 140),
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            // En los ejemplos de Uber el precio base a veces supera al final por una rebaja.
            basePriceMinor: Math.min(minor(item.price?.base_unit_price ?? item.price?.unit_price), unit),
            unitPriceMinor: unit,
            modifiers: listOf(item.selected_modifier_groups).flatMap((group) => listOf(group.selected_items).map((option) => ({
                group: textOf(group.title, 80) ?? '', option: textOf(option.title, 80) ?? 'Opción', priceDeltaMinor: minor(option.price?.unit_price),
            }))),
        };
    });
    if (!raw?.id || !raw?.store?.id || items.length === 0) throw new DeliveryAppError('Uber Eats envió un pedido incompleto.', 422);
    const placedAt = new Date(raw.placed_at ?? Date.now());
    const ready = new Date(raw.estimated_ready_for_pickup_at ?? NaN);
    const subtotalMinor = minor(charges.sub_total) || items.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0);
    const name = [textOf(raw.eater?.first_name, 40), textOf(raw.eater?.last_name, 1)].filter(Boolean).join(' ');
    return {
        externalId: String(raw.id),
        storeId: String(raw.store.id),
        displayId: textOf(raw.display_id, 40) ?? String(raw.id).slice(-5),
        state: STATES[String(raw.current_state)] ?? 'new',
        customerName: name || null,
        note: textOf(raw.cart?.special_instructions, 280),
        currency,
        items,
        subtotalMinor,
        discountMinor: charges.sub_total_promo_applied ? Math.max(0, subtotalMinor - minor(charges.sub_total_promo_applied)) : 0,
        placedAt: Number.isNaN(placedAt.getTime()) ? new Date() : placedAt,
        readyFor: ready.getTime() > Date.now() + SCHEDULED_AHEAD_MS ? ready : null,
    };
}

export const uberEatsGateway: DeliveryAppGateway = {
    async login(clientId, clientSecret) {
        const body = await sendJson('https://auth.uber.com/oauth/v2/token', {
            method: 'POST', form: { client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials', scope: 'eats.store eats.order' },
        });
        if (!body?.access_token) throw new DeliveryAppError('Uber Eats no entregó acceso.', 401);
        return { accessToken: String(body.access_token), expiresAt: new Date(Date.now() + (Number(body.expires_in) || 3600) * 1000) };
    },
    verifyStore: async (token, storeId) => textOf((await sendJson(`${API}/v1/eats/stores/${encodeURIComponent(storeId)}`, { method: 'GET', headers: bearer(token) }))?.name, 160),
    getOrder: async (token, id) => parseUberOrder(await sendJson(`${API}/v2/eats/order/${encodeURIComponent(id)}`, { method: 'GET', headers: bearer(token) })),
    async accept(token, id, prepMinutes, reference) {
        await sendJson(`${order(id)}/accept_pos_order`, { method: 'POST', headers: bearer(token), json: { reason: 'accepted', pickup_time: Math.floor(Date.now() / 1000) + prepMinutes * 60, external_reference_id: reference } });
    },
    async reject(token, id, reason) {
        await sendJson(`${order(id)}/deny_pos_order`, { method: 'POST', headers: bearer(token), json: { reason: { explanation: reason, code: 'OTHER' } } });
    },
    async cancel(token, id, reason) {
        await sendJson(`${order(id)}/cancel`, { method: 'POST', headers: bearer(token), json: { reason: 'OTHER', details: reason } });
    },
};

export function verifyUberEatsSignature(rawBody: string, signature: string | undefined, clientSecret: string): boolean {
    const expected = createHmac('sha256', clientSecret).update(rawBody, 'utf8').digest();
    const received = Buffer.from(signature?.trim().toLowerCase() ?? '', 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
}

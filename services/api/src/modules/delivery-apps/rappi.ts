import { createHmac, timingSafeEqual } from 'node:crypto';
import { DeliveryAppError, listOf, minorDigits, sendJson, textOf, type DeliveryAppGateway, type ExternalOrder } from './types.js';

/** Rappi. https://dev-portal.rappi.com — por ahora solo los dominios de Chile, los únicos comprobados. */
const AUTH = 'https://api.rappi.cl/restaurants/auth/v1/token/login/integrations/';
const API = 'https://services.rappi.cl/api/v2/restaurants-integrations-public-api';
const bearer = (token: string) => ({ 'x-authorization': `Bearer ${token}` });
const order = (id: string) => `${API}/orders/${encodeURIComponent(id)}`;

/** Los montos vienen en la moneda, no en centésimos. */
export function parseRappiOrder(raw: any, currency: string, storeId: string): ExternalOrder {
    const detail = raw?.order_detail;
    const minor = (value: unknown) => Math.max(0, Math.round((Number(value) || 0) * 10 ** minorDigits(currency)));
    const items = listOf(detail?.items).map((item) => {
        const basePriceMinor = minor(item.price);
        const modifiers = listOf(item.subitems).map((option) => {
            const units = Math.max(1, Number(option.quantity) || 1);
            return { group: '', option: `${units > 1 ? `${units}× ` : ''}${textOf(option.name, 80) ?? 'Opción'}`, priceDeltaMinor: minor(option.price) * units };
        });
        return {
            reference: textOf(item.sku, 120),
            name: textOf(item.name, 120) ?? 'Producto',
            note: textOf(item.comments, 140),
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            basePriceMinor,
            unitPriceMinor: basePriceMinor + modifiers.reduce((sum, option) => sum + option.priceDeltaMinor, 0),
            modifiers,
        };
    });
    if (!detail?.order_id || items.length === 0) throw new DeliveryAppError('Rappi envió un pedido incompleto.', 422);
    // El total de rebajas incluye lo que paga Rappi; al restaurante le descuentan solo su parte.
    const discount = listOf(detail.discounts).reduce((sum, item) => sum + (item.type === 'shipping' ? 0 : Number(item.amount_by_partner) || 0), 0);
    const customer = raw.customer ?? detail.customer;
    const name = [textOf(customer?.first_name, 40), textOf(customer?.last_name, 1)].filter(Boolean).join(' ');
    return {
        externalId: String(detail.order_id),
        storeId,
        displayId: String(detail.order_id).slice(-6),
        state: 'new',
        customerName: name || null,
        note: null,
        currency,
        items,
        subtotalMinor: minor(detail.totals?.total_products) || items.reduce((sum, item) => sum + item.unitPriceMinor * item.quantity, 0),
        discountMinor: minor(discount),
        placedAt: new Date(),
        readyFor: null,
    };
}

const newOrders = async (token: string, path: string) => listOf(await sendJson(`${API}${path}`, { method: 'GET', headers: bearer(token) }).catch((error) => {
    // Sin pedidos, algunas tiendas responden 404.
    if (error instanceof DeliveryAppError && error.status === 404) return [];
    throw error;
}));

export const rappiGateway: DeliveryAppGateway = {
    async login(clientId, clientSecret) {
        const body = await sendJson(AUTH, { method: 'POST', json: { client_id: clientId, client_secret: clientSecret } });
        if (!body?.access_token) throw new DeliveryAppError('Rappi no entregó acceso.', 401);
        return { accessToken: String(body.access_token), expiresAt: new Date(Date.now() + (Number(body.expires_in) || 3600) * 1000) };
    },
    async verifyStore(token, storeId) {
        await sendJson(`${API}/orders/status/sent?storeId=${encodeURIComponent(storeId)}`, { method: 'GET', headers: bearer(token) });
        return null;
    },
    /** Los nuevos se entregan una sola vez: se suman los entregados que nadie ha tomado, por si algo falló antes. */
    async listNew(token, storeId, currency) {
        const query = `storeId=${encodeURIComponent(storeId)}`;
        const rows = [...await newOrders(token, `/orders?${query}`), ...await newOrders(token, `/orders/status/sent?${query}`)];
        const orders = new Map<string, ExternalOrder>();
        for (const row of rows) {
            const store = row?.store ?? row?.order_detail?.store;
            // Si la respuesta trae otra tienda de la misma cuenta, no es de este local.
            const ids = [store?.internal_id, store?.external_id].filter((id) => id !== undefined && id !== null && id !== '').map(String);
            if (ids.length > 0 && !ids.includes(storeId)) continue;
            try {
                const parsed = parseRappiOrder(row, currency, storeId);
                orders.set(parsed.externalId, parsed);
            } catch (error) {
                console.error('[rappi] pedido ilegible', row?.order_detail?.order_id, error);
            }
        }
        return [...orders.values()];
    },
    async accept(token, id, prepMinutes) {
        await sendJson(`${order(id)}/take/${prepMinutes}`, { method: 'PUT', headers: bearer(token) });
    },
    async reject(token, id, reason) {
        await sendJson(`${order(id)}/reject`, { method: 'PUT', headers: bearer(token), json: { reason } });
    },
    async ready(token, id) {
        await sendJson(`${order(id)}/ready-for-pickup`, { method: 'POST', headers: bearer(token) });
    },
    async subscribe(token, storeId, url) {
        const body = await sendJson(`${API}/webhook`, { method: 'POST', headers: bearer(token), json: { event: 'ORDER_EVENT_CANCEL', data: [{ url, stores: [storeId] }] } });
        if (!body?.secret) throw new DeliveryAppError('Rappi no entregó la clave del aviso.', 502);
        return String(body.secret);
    },
};

/** `Rappi-Signature: t=…,sign=…` = HMAC-SHA256 de `t.cuerpo`. */
export function verifyRappiSignature(rawBody: string, header: string | undefined, secret: string): boolean {
    const parts = new Map((header ?? '').split(',').map((part) => { const at = part.indexOf('='); return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const; }));
    const expected = createHmac('sha256', secret).update(`${parts.get('t') ?? ''}.${rawBody}`, 'utf8').digest();
    const received = Buffer.from(parts.get('sign') ?? '', 'hex');
    return Boolean(parts.get('t')) && received.length === expected.length && timingSafeEqual(received, expected);
}

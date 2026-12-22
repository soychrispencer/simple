import {
    createCheckoutPreference,
    getPaymentById,
    refundPayment,
} from '../mercadopago/service.js';
import { resolveMercadoPagoPreferenceCheckoutUrl } from '../mercadopago/checkout-helpers.js';
import { TicketDomainError } from './events.js';
import { getValidOrganizerMpAccessToken } from './organizers.js';

export const RESERVATION_TTL_MINUTES = 15;
export interface TicketPaymentGatewayAdapter {
    readonly provider: string;
    createPreference(input: {
        orderId: string;
        publicId: string;
        title: string;
        amount: number;
        currency: string;
        buyerEmail: string;
        buyerName: string;
        organizerId: string;
        accessToken: string;
        expiresAt: Date;
        orderAccessToken: string;
        appOrigin: string;
    }): Promise<{ preferenceId: string; checkoutUrl: string }>;
    verifyPaymentServerToServer(input: {
        paymentId: string;
        organizerId: string;
    }): Promise<Record<string, unknown>>;
    refundPaymentTotal(input: {
        paymentId: string;
        organizerId: string;
        idempotencyKey: string;
        /** Sin monto se devuelve el pago completo. */
        amount?: number;
    }): Promise<Record<string, unknown>>;
}

function resolveTicketsWebhookUrl(publicId: string): string | undefined {
    const apiBase = (process.env.API_BASE_URL || '').trim();
    if (!apiBase) return undefined;
    try {
        const url = new URL('/api/tickets/payments/mercadopago/webhook', apiBase.endsWith('/') ? apiBase : `${apiBase}/`);
        url.searchParams.set('order', publicId);
        if (process.env.NODE_ENV === 'production' && url.protocol !== 'https:') {
            return undefined;
        }
        return url.toString();
    } catch {
        return undefined;
    }
}

export const mercadoPagoTicketsGateway: TicketPaymentGatewayAdapter = {
    provider: 'mercadopago',
    async createPreference(input) {
        const orderUrl = `${input.appOrigin}/orden/${encodeURIComponent(input.publicId)}?token=${encodeURIComponent(input.orderAccessToken)}`;
        const preference = await createCheckoutPreference({
            externalReference: input.orderId,
            title: input.title,
            description: `Entradas ${input.title} (${input.publicId})`,
            amount: input.amount,
            currencyId: input.currency,
            payerEmail: input.buyerEmail,
            payerName: input.buyerName,
            backUrls: {
                success: `${orderUrl}&checkout=success`,
                failure: `${orderUrl}&checkout=failure`,
                pending: `${orderUrl}&checkout=pending`,
            },
            metadata: {
                vertical: 'simpletickets',
                orderId: input.orderId,
                publicId: input.publicId,
                platformFee: 0,
            },
            accessToken: input.accessToken,
            notificationUrl: resolveTicketsWebhookUrl(input.publicId),
            expiresAt: input.expiresAt,
        });
        const checkoutUrl = resolveMercadoPagoPreferenceCheckoutUrl(preference);
        if (!checkoutUrl) {
            throw new TicketDomainError('Mercado Pago no devolvió una URL de pago válida.', 'MP_CHECKOUT_URL_MISSING', 502);
        }
        return {
            preferenceId: preference.id,
            checkoutUrl,
        };
    },
    async verifyPaymentServerToServer(input) {
        const token = await getValidOrganizerMpAccessToken(input.organizerId);
        if (!token) {
            throw new TicketDomainError('El organizador no tiene una sesión válida de Mercado Pago.', 'MP_NOT_CONNECTED', 409);
        }
        return getPaymentById(input.paymentId, { accessToken: token });
    },
    async refundPaymentTotal(input) {
        const token = await getValidOrganizerMpAccessToken(input.organizerId);
        if (!token) {
            throw new TicketDomainError('El organizador no tiene una sesión válida de Mercado Pago para reembolsar.', 'MP_NOT_CONNECTED', 409);
        }
        return refundPayment({
            paymentId: input.paymentId,
            idempotencyKey: input.idempotencyKey,
            ...(input.amount != null ? { amount: input.amount } : {}),
            accessToken: token,
        });
    },
};

export function extractMercadoPagoProviderFee(paymentPayload: Record<string, unknown>): {
    providerFeeAmount: number | null;
    netReceivedAmount: number | null;
} {
    const feeDetails = Array.isArray(paymentPayload.fee_details) ? paymentPayload.fee_details : [];
    let feeSum = 0;
    let hasFee = false;
    for (const entry of feeDetails) {
        if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).amount === 'number') {
            feeSum += Math.round(Number((entry as Record<string, unknown>).amount));
            hasFee = true;
        }
    }
    const txDetails = paymentPayload.transaction_details && typeof paymentPayload.transaction_details === 'object'
        ? (paymentPayload.transaction_details as Record<string, unknown>)
        : null;
    const netRaw = txDetails && typeof txDetails.net_received_amount === 'number'
        ? Math.round(txDetails.net_received_amount)
        : null;
    return {
        providerFeeAmount: hasFee ? feeSum : null,
        netReceivedAmount: netRaw,
    };
}

export function sanitizeMpRawPayload(payload: Record<string, unknown>): Record<string, unknown> {
    return {
        id: payload.id ?? null,
        status: payload.status ?? null,
        status_detail: payload.status_detail ?? null,
        external_reference: payload.external_reference ?? null,
        transaction_amount: payload.transaction_amount ?? null,
        currency_id: payload.currency_id ?? null,
        date_approved: payload.date_approved ?? null,
        payment_method_id: payload.payment_method_id ?? null,
        payment_type_id: payload.payment_type_id ?? null,
        fee_details: payload.fee_details ?? null,
        transaction_details: payload.transaction_details ?? null,
    };
}

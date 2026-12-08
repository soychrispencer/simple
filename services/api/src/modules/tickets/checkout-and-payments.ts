import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketCoupons,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketPayments,
    ticketPaymentWebhookEvents,
    ticketPromoters,
    ticketRefunds,
    tickets,
    ticketTokens,
} from '../../db/schema/tickets.js';
import {
    createCheckoutPreference,
    getPaymentById,
    refundPayment,
    verifyMercadoPagoWebhookSignature,
} from '../mercadopago/service.js';
import { resolveMercadoPagoPreferenceCheckoutUrl } from '../mercadopago/checkout-helpers.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { getOrganizerEventDetail, TicketDomainError } from './events.js';
import { confirmOrderReservationsTx, releaseExpiredTicketReservations, releaseOrderReservationsTx, reserveTicketInventoryTx } from './inventory.js';
import { generateQrDataUrl, generateTicketPdfBuffer, issueTicketsForOrderTx } from './issuance.js';
import { getValidOrganizerMpAccessToken } from './organizers.js';
import { resolveAndApplyCouponTx } from './promotions.js';
import { confirmOrderSeatsTx, releaseOrderSeatsTx, reserveSeatsForOrderTx } from './seatmaps-and-waitlist.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import type { TicketEventCancelResponse, TicketEventCancelSummary } from '@simple/types';
import {
    buildQrPayload,
    computeOrderAccessToken,
    decryptTicketQrSecret,
    generateOpaqueToken,
    generatePublicCode,
    logTicketAudit,
    resolveTicketsAppOrigin,
    verifyOrderAccessToken,
} from './utils.js';
import type {
    CreateTicketCheckoutInput,
    TicketCheckoutResponse,
    TicketOrderPublicView,
} from '@simple/types';

const RESERVATION_TTL_MINUTES = 15;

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
            accessToken: token,
        });
    },
};

function splitBuyerName(input: CreateTicketCheckoutInput): { firstName: string; lastName: string } {
    const explicitFirst = input.buyerFirstName?.trim() || '';
    const explicitLast = input.buyerLastName?.trim() || '';
    if (explicitFirst && explicitLast) {
        return { firstName: explicitFirst, lastName: explicitLast };
    }
    const parts = (input.buyerName || '').trim().split(/\s+/).filter(Boolean);
    const firstName = explicitFirst || parts[0] || 'Comprador';
    const lastName = explicitLast || parts.slice(1).join(' ') || '-';
    return { firstName, lastName };
}

function extractMercadoPagoProviderFee(paymentPayload: Record<string, unknown>): {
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

function sanitizeMpRawPayload(payload: Record<string, unknown>): Record<string, unknown> {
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

export async function createTicketCheckout(input: {
    eventSlug: string;
    payload: CreateTicketCheckoutInput;
    buyerUserId?: string | null;
    originHeader?: string | null;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<TicketCheckoutResponse> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const appOrigin = (input.originHeader && /^https?:\/\//i.test(input.originHeader)
        ? input.originHeader.replace(/\/+$/, '')
        : resolveTicketsAppOrigin());

    // Liberar reservas vencidas antes de intentar reservar
    await releaseExpiredTicketReservations(25).catch(() => {});

    const [event] = await db.select()
        .from(ticketEvents)
        .where(eq(ticketEvents.slug, input.eventSlug.trim().toLowerCase()))
        .limit(1);

    if (!event) {
        throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    }

    // Idempotencia estricta por (eventId, idempotencyKey)
    const existingOrder = await db.query.ticketOrders.findFirst({
        where: and(
            eq(ticketOrders.eventId, event.id),
            eq(ticketOrders.idempotencyKey, input.payload.idempotencyKey.trim()),
        ),
    });

    if (existingOrder) {
        const orderAccessToken = computeOrderAccessToken(existingOrder.id, existingOrder.accessTokenHash);
        const existingPayment = await db.query.ticketPayments.findFirst({
            where: eq(ticketPayments.orderId, existingOrder.id),
        });
        return {
            ok: true,
            checkoutUrl: existingPayment?.checkoutUrl ?? null,
            order: {
                publicId: existingOrder.publicId,
                accessToken: orderAccessToken,
                expiresAt: existingOrder.expiresAt ? existingOrder.expiresAt.toISOString() : null,
            },
        };
    }

    const organizer = await db.query.ticketOrganizers.findFirst({
        where: eq(ticketOrganizers.id, event.organizerId),
    });
    if (!organizer) {
        throw new TicketDomainError('Organizador no encontrado.', 'ORGANIZER_NOT_FOUND', 404);
    }

    const { firstName, lastName } = splitBuyerName(input.payload);
    const buyerEmail = input.payload.buyerEmail.trim().toLowerCase();
    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MINUTES * 60_000);
    const accessSecretNonce = generateOpaqueToken(24);

    const txResult = await db.transaction(async (tx) => {
        const publicId = generatePublicCode('ORD');

        const [order] = await tx.insert(ticketOrders).values({
            publicId,
            accessTokenHash: accessSecretNonce,
            accountId: event.accountId,
            eventId: event.id,
            buyerUserId: input.buyerUserId ?? null,
            buyerFirstName: firstName,
            buyerLastName: lastName,
            buyerEmail,
            buyerPhone: input.payload.buyerPhone?.trim() || null,
            marketingOptIn: Boolean(input.payload.marketingOptIn),
            privacyAcceptedAt: new Date(),
            subtotalAmount: 0,
            discountAmount: 0,
            platformFeeAmount: 0,
            totalAmount: 0,
            currency: event.currency || 'CLP',
            status: 'pending',
            idempotencyKey: input.payload.idempotencyKey.trim(),
            expiresAt,
        }).returning();

        const reservedItems = await reserveTicketInventoryTx(tx, {
            eventId: event.id,
            orderId: order.id,
            items: input.payload.items,
            expiresAt,
        });

        if (input.payload.seatIds?.length) {
            const totalRequestedQty = reservedItems.reduce((sum, item) => sum + item.quantity, 0);
            await reserveSeatsForOrderTx(tx, {
                eventId: event.id,
                orderId: order.id,
                seatIds: input.payload.seatIds,
                expectedTotalQty: totalRequestedQty,
                expiresAt,
            });
        }

        const subtotalAmount = reservedItems.reduce((sum, item) => sum + item.subtotal, 0);
        let discountAmount = 0;
        let couponId: string | null = null;
        let promoterId: string | null = null;

        if (input.payload.couponCode?.trim()) {
            const couponApplied = await resolveAndApplyCouponTx(tx, {
                accountId: event.accountId,
                eventId: event.id,
                couponCode: input.payload.couponCode,
                items: reservedItems.map((item) => ({
                    ticketTypeId: item.ticketType.id,
                    subtotal: item.subtotal,
                })),
                lockForUpdate: true,
            });
            discountAmount = couponApplied.discountAmount;
            couponId = couponApplied.coupon.id;
            await tx.update(ticketCoupons)
                .set({ usedCount: sql`${ticketCoupons.usedCount} + 1`, updatedAt: new Date() })
                .where(eq(ticketCoupons.id, couponApplied.coupon.id));
        }

        if (input.payload.promoterCode?.trim()) {
            const cleanPromoter = input.payload.promoterCode.trim().toLowerCase();
            const [promoter] = await tx.select()
                .from(ticketPromoters)
                .where(and(
                    eq(ticketPromoters.eventId, event.id),
                    sql`lower(${ticketPromoters.code}) = ${cleanPromoter}`,
                    eq(ticketPromoters.isActive, true),
                ))
                .limit(1);
            if (promoter) promoterId = promoter.id;
        }

        const totalAmount = Math.max(0, subtotalAmount - discountAmount);

        for (const item of reservedItems) {
            await tx.insert(ticketOrderItems).values({
                orderId: order.id,
                ticketTypeId: item.ticketType.id,
                ticketTypeNameSnapshot: item.ticketType.name,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                discountAmount: 0,
                subtotalAmount: item.subtotal,
            });
        }

        const isFreeOrder = totalAmount === 0;
        const [updatedOrder] = await tx.update(ticketOrders).set({
            couponId,
            promoterId,
            subtotalAmount,
            discountAmount,
            platformFeeAmount: 0,
            totalAmount,
            status: isFreeOrder ? 'paid' : 'awaiting_payment',
            paidAt: isFreeOrder ? new Date() : null,
            updatedAt: new Date(),
        }).where(eq(ticketOrders.id, order.id)).returning();

        let deliveryId: string | null = null;
        if (isFreeOrder) {
            await confirmOrderReservationsTx(tx, order.id, event.id);
            await confirmOrderSeatsTx(tx, order.id);
            await tx.insert(ticketPayments).values({
                accountId: event.accountId,
                orderId: order.id,
                provider: 'free',
                amount: 0,
                providerFeeAmount: 0,
                netReceivedAmount: 0,
                currency: event.currency || 'CLP',
                status: 'approved',
                confirmedVia: 'free_checkout',
                confirmedAt: new Date(),
            });
            await issueTicketsForOrderTx(tx, order.id);
            const delivery = await enqueueTicketDeliveryTx(tx, {
                accountId: event.accountId,
                orderId: order.id,
                recipientEmail: buyerEmail,
                kind: 'confirmation_tickets',
            });
            deliveryId = delivery.id;
        }

        return { order: updatedOrder, isFreeOrder, deliveryId };
    });

    const orderAccessToken = computeOrderAccessToken(txResult.order.id, txResult.order.accessTokenHash);

    if (txResult.isFreeOrder) {
        if (txResult.deliveryId) {
            void deliverSingleTicketEmail(txResult.deliveryId);
        }
        void dispatchTicketWebhookEvent({
            accountId: event.accountId,
            eventName: 'order.paid',
            data: {
                eventId: event.id,
                orderPublicId: txResult.order.publicId,
                totalAmount: 0,
                buyerEmail,
            },
        });
        return {
            ok: true,
            checkoutUrl: null,
            order: {
                publicId: txResult.order.publicId,
                accessToken: orderAccessToken,
                expiresAt: null,
            },
        };
    }

    // Flujo pagado con Mercado Pago usando la cuenta conectada del organizador
    try {
        const organizerAccessToken = await getValidOrganizerMpAccessToken(organizer.id);
        if (!organizerAccessToken) {
            throw new TicketDomainError(
                'El organizador aún no tiene conectada una cuenta Mercado Pago para recibir pagos.',
                'ORGANIZER_MP_NOT_CONNECTED',
                409,
            );
        }

        const pref = await gateway.createPreference({
            orderId: txResult.order.id,
            publicId: txResult.order.publicId,
            title: event.title,
            amount: txResult.order.totalAmount,
            currency: txResult.order.currency,
            buyerEmail: txResult.order.buyerEmail,
            buyerName: `${txResult.order.buyerFirstName} ${txResult.order.buyerLastName}`.trim(),
            organizerId: organizer.id,
            accessToken: organizerAccessToken,
            expiresAt,
            orderAccessToken,
            appOrigin,
        });

        await db.insert(ticketPayments).values({
            accountId: event.accountId,
            orderId: txResult.order.id,
            provider: gateway.provider,
            providerPreferenceId: pref.preferenceId,
            checkoutUrl: pref.checkoutUrl,
            amount: txResult.order.totalAmount,
            currency: txResult.order.currency,
            status: 'created',
        });

        return {
            ok: true,
            checkoutUrl: pref.checkoutUrl,
            order: {
                publicId: txResult.order.publicId,
                accessToken: orderAccessToken,
                expiresAt: expiresAt.toISOString(),
            },
        };
    } catch (error) {
        // Si falla la creación de preferencia en MP, liberar inmediatamente los cupos reservados
        await db.transaction(async (tx) => {
            await releaseOrderReservationsTx(tx, txResult.order.id, 'released');
            await tx.update(ticketOrders)
                .set({ status: 'failed', updatedAt: new Date() })
                .where(eq(ticketOrders.id, txResult.order.id));
        }).catch(() => {});
        throw error;
    }
}

/**
 * Confirma un pago verificado S2S de manera idempotente, emite tickets y encola entrega por correo.
 */
export async function applyVerifiedPaymentConfirmation(input: {
    orderId: string;
    provider: string;
    providerPaymentId: string;
    providerPayload: Record<string, unknown>;
    confirmedVia: 'webhook' | 'server_verify';
}): Promise<{ status: string; issuedCount: number }> {
    const mpStatus = String(input.providerPayload.status ?? '').toLowerCase();
    const mpAmount = Math.round(Number(input.providerPayload.transaction_amount ?? 0));
    const mpCurrency = String(input.providerPayload.currency_id ?? 'CLP').toUpperCase();
    const mpExternalRef = String(input.providerPayload.external_reference ?? '');

    const result = await db.transaction(async (tx) => {
        const [order] = await tx.select()
            .from(ticketOrders)
            .where(eq(ticketOrders.id, input.orderId))
            .limit(1)
            .for('update');

        if (!order) {
            throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
        }

        if (mpExternalRef && mpExternalRef !== order.id) {
            throw new TicketDomainError('Referencia externa de pago no coincide con la orden.', 'PAYMENT_REFERENCE_MISMATCH', 409);
        }

        const sanitized = sanitizeMpRawPayload(input.providerPayload);
        const { providerFeeAmount, netReceivedAmount } = extractMercadoPagoProviderFee(input.providerPayload);

        if (mpStatus === 'approved') {
            if (mpCurrency !== order.currency.toUpperCase() || mpAmount !== order.totalAmount) {
                await tx.update(ticketOrders)
                    .set({ status: 'payment_review', updatedAt: new Date() })
                    .where(eq(ticketOrders.id, order.id));
                throw new TicketDomainError(
                    `Monto o moneda inconsistentes (esperado ${order.totalAmount} ${order.currency}, recibido ${mpAmount} ${mpCurrency}).`,
                    'PAYMENT_AMOUNT_MISMATCH',
                    409,
                );
            }

            if (order.status === 'paid') {
                const existing = await issueTicketsForOrderTx(tx, order.id);
                return { status: 'paid', issuedCount: existing.length, deliveryId: null as string | null };
            }

            const existingPaymentByOrder = await tx.select()
                .from(ticketPayments)
                .where(eq(ticketPayments.orderId, order.id))
                .limit(1)
                .for('update');

            if (existingPaymentByOrder.length > 0) {
                await tx.update(ticketPayments).set({
                    providerPaymentId: input.providerPaymentId,
                    providerFeeAmount,
                    netReceivedAmount,
                    status: 'approved',
                    providerStatusDetail: String(input.providerPayload.status_detail ?? ''),
                    confirmedVia: input.confirmedVia,
                    rawResponse: sanitized,
                    confirmedAt: new Date(),
                    updatedAt: new Date(),
                }).where(eq(ticketPayments.id, existingPaymentByOrder[0]!.id));
            } else {
                await tx.insert(ticketPayments).values({
                    accountId: order.accountId,
                    orderId: order.id,
                    provider: input.provider,
                    providerPaymentId: input.providerPaymentId,
                    amount: order.totalAmount,
                    providerFeeAmount,
                    netReceivedAmount,
                    currency: order.currency,
                    status: 'approved',
                    providerStatusDetail: String(input.providerPayload.status_detail ?? ''),
                    confirmedVia: input.confirmedVia,
                    rawResponse: sanitized,
                    confirmedAt: new Date(),
                });
            }

            // Si la orden estaba en expired por demora del webhook, intentar re-confirmar si no hay sobreventa
            await confirmOrderReservationsTx(tx, order.id, order.eventId);
            await confirmOrderSeatsTx(tx, order.id);

            await tx.update(ticketOrders).set({
                status: 'paid',
                paidAt: new Date(),
                updatedAt: new Date(),
            }).where(eq(ticketOrders.id, order.id));

            const issued = await issueTicketsForOrderTx(tx, order.id);
            const delivery = await enqueueTicketDeliveryTx(tx, {
                accountId: order.accountId,
                orderId: order.id,
                recipientEmail: order.buyerEmail,
                kind: 'confirmation_tickets',
            });

            void dispatchTicketWebhookEvent({
                accountId: order.accountId,
                eventName: 'order.paid',
                data: {
                    eventId: order.eventId,
                    orderPublicId: order.publicId,
                    totalAmount: order.totalAmount,
                    buyerEmail: order.buyerEmail,
                },
            });

            return { status: 'paid', issuedCount: issued.length, deliveryId: delivery.id };
        }

        if (mpStatus === 'refunded' || mpStatus === 'charged_back') {
            await tx.update(ticketPayments).set({
                providerPaymentId: input.providerPaymentId,
                status: mpStatus === 'charged_back' ? 'in_dispute' : 'refunded',
                rawResponse: sanitized,
                updatedAt: new Date(),
            }).where(eq(ticketPayments.orderId, order.id));

            if (mpStatus === 'refunded' && order.status !== 'refunded') {
                await tx.update(ticketOrders).set({
                    status: 'refunded',
                    refundedAt: new Date(),
                    updatedAt: new Date(),
                }).where(eq(ticketOrders.id, order.id));
                await tx.update(tickets).set({
                    status: 'refunded',
                    voidedAt: new Date(),
                    voidReason: 'Reembolsado en Mercado Pago',
                }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
            }
            return { status: order.status, issuedCount: 0, deliveryId: null as string | null };
        }

        if (mpStatus === 'rejected' || mpStatus === 'cancelled') {
            await tx.update(ticketPayments).set({
                providerPaymentId: input.providerPaymentId,
                status: mpStatus === 'cancelled' ? 'voided' : 'rejected',
                providerStatusDetail: String(input.providerPayload.status_detail ?? ''),
                rawResponse: sanitized,
                updatedAt: new Date(),
            }).where(eq(ticketPayments.orderId, order.id));
            return { status: order.status, issuedCount: 0, deliveryId: null as string | null };
        }

        // Pendiente / en proceso
        if (order.status === 'awaiting_payment' || order.status === 'pending') {
            await tx.update(ticketOrders).set({
                status: 'payment_pending',
                updatedAt: new Date(),
            }).where(eq(ticketOrders.id, order.id));
        }

        return { status: 'payment_pending', issuedCount: 0, deliveryId: null as string | null };
    });

    if (result.deliveryId) {
        void deliverSingleTicketEmail(result.deliveryId);
    }

    return { status: result.status, issuedCount: result.issuedCount };
}

export async function handleMercadoPagoTicketsWebhook(input: {
    orderPublicId?: string;
    xSignature?: string;
    xRequestId?: string;
    queryDataId?: string;
    body: Record<string, unknown> | null;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<{ ok: boolean; statusCode: number; message: string }> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const body = input.body ?? {};
    const bodyData = body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : null;
    const dataId = (input.queryDataId || (bodyData?.id != null ? String(bodyData.id) : '') || '').trim();
    const externalEventId = body.id != null ? String(body.id) : (dataId ? `mp:${dataId}:${String(body.action ?? body.type ?? 'payment')}` : null);
    const topic = String(body.type ?? body.topic ?? '').trim() || null;

    // Verificar firma del webhook
    const signatureResult = verifyMercadoPagoWebhookSignature({
        xSignature: input.xSignature,
        xRequestId: input.xRequestId,
        dataId: dataId || null,
    });
    const signatureValid = signatureResult === true || signatureResult === 'unsigned';

    let resolvedOrder = input.orderPublicId
        ? await db.query.ticketOrders.findFirst({ where: eq(ticketOrders.publicId, input.orderPublicId.trim()) })
        : undefined;

    const [webhookEvent] = await db.insert(ticketPaymentWebhookEvents).values({
        provider: 'mercadopago',
        externalEventId,
        topic,
        signatureValid,
        orderId: resolvedOrder?.id ?? null,
        payload: body,
        processingStatus: signatureValid ? 'received' : 'ignored',
        errorMessage: signatureValid ? null : 'Firma inválida de webhook',
    }).onConflictDoNothing().returning();

    if (!webhookEvent) {
        // Evento duplicado ya recibido
        return { ok: true, statusCode: 200, message: 'Evento ya procesado (idempotente).' };
    }

    if (!signatureValid) {
        return { ok: false, statusCode: 401, message: 'Firma de webhook inválida.' };
    }

    if (!dataId || (topic && topic !== 'payment')) {
        await db.update(ticketPaymentWebhookEvents)
            .set({ processingStatus: 'ignored', processedAt: new Date() })
            .where(eq(ticketPaymentWebhookEvents.id, webhookEvent.id));
        return { ok: true, statusCode: 200, message: 'Notificación no correspondiente a pago.' };
    }

    if (!resolvedOrder) {
        const paymentMatch = await db.query.ticketPayments.findFirst({
            where: eq(ticketPayments.providerPaymentId, dataId),
        });
        if (paymentMatch) {
            resolvedOrder = await db.query.ticketOrders.findFirst({
                where: eq(ticketOrders.id, paymentMatch.orderId),
            });
        }
    }

    if (!resolvedOrder) {
        await db.update(ticketPaymentWebhookEvents).set({
            processingStatus: 'failed',
            errorMessage: 'No se pudo asociar la notificación a una orden existente.',
            processedAt: new Date(),
        }).where(eq(ticketPaymentWebhookEvents.id, webhookEvent.id));
        return { ok: false, statusCode: 404, message: 'Orden no encontrada para este webhook.' };
    }

    const eventRow = await db.query.ticketEvents.findFirst({
        where: eq(ticketEvents.id, resolvedOrder.eventId),
        columns: { organizerId: true },
    });
    if (!eventRow) {
        return { ok: false, statusCode: 404, message: 'Evento de la orden no encontrado.' };
    }

    try {
        const paymentPayload = await gateway.verifyPaymentServerToServer({
            paymentId: dataId,
            organizerId: eventRow.organizerId,
        });

        await applyVerifiedPaymentConfirmation({
            orderId: resolvedOrder.id,
            provider: 'mercadopago',
            providerPaymentId: dataId,
            providerPayload: paymentPayload,
            confirmedVia: 'webhook',
        });

        await db.update(ticketPaymentWebhookEvents).set({
            orderId: resolvedOrder.id,
            processingStatus: 'processed',
            processedAt: new Date(),
        }).where(eq(ticketPaymentWebhookEvents.id, webhookEvent.id));

        return { ok: true, statusCode: 200, message: 'Pago conciliado correctamente.' };
    } catch (error) {
        const msg = error instanceof Error ? error.message : 'Error conciliando pago';
        await db.update(ticketPaymentWebhookEvents).set({
            orderId: resolvedOrder.id,
            processingStatus: 'failed',
            errorMessage: msg,
            processedAt: new Date(),
        }).where(eq(ticketPaymentWebhookEvents.id, webhookEvent.id));
        return { ok: false, statusCode: 500, message: msg };
    }
}

export async function getPublicTicketOrderView(input: {
    publicId: string;
    accessToken?: string;
    authenticatedUserId?: string | null;
}): Promise<TicketOrderPublicView | null> {
    const order = await db.query.ticketOrders.findFirst({
        where: eq(ticketOrders.publicId, input.publicId.trim()),
    });
    if (!order) return null;

    const authorizedByToken = Boolean(
        input.accessToken && verifyOrderAccessToken(order.id, order.accessTokenHash, input.accessToken),
    );
    const authorizedByUser = Boolean(input.authenticatedUserId && order.buyerUserId === input.authenticatedUserId);

    if (!authorizedByToken && !authorizedByUser) {
        throw new TicketDomainError('No tienes permiso para acceder a esta orden.', 'ORDER_FORBIDDEN', 403);
    }

    const [event] = await db.select()
        .from(ticketEvents)
        .where(eq(ticketEvents.id, order.eventId))
        .limit(1);
    if (!event) return null;

    const [organizer, orderTickets, items, attendees] = await Promise.all([
        db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) }),
        db.select().from(tickets).where(eq(tickets.orderId, order.id)).orderBy(asc(tickets.createdAt)),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.orderId, order.id)),
        db.select().from(ticketAttendees).where(eq(ticketAttendees.orderId, order.id)),
    ]);

    const itemMap = new Map(items.map((item) => [item.id, item]));
    const attendeeMap = new Map(attendees.map((att) => [att.id, att]));
    const ticketViews: TicketOrderPublicView['tickets'] = [];

    for (const t of orderTickets) {
        const [tok] = await db.select().from(ticketTokens).where(eq(ticketTokens.ticketId, t.id)).limit(1);
        const rawToken = tok?.tokenEncrypted ? decryptTicketQrSecret(tok.tokenEncrypted) : null;
        const qrPayload = rawToken ? buildQrPayload(rawToken) : null;
        const qrDataUrl = qrPayload ? await generateQrDataUrl(qrPayload) : null;
        const att = attendeeMap.get(t.attendeeId);
        ticketViews.push({
            id: t.id,
            code: t.publicCode,
            status: t.status as NonNullable<TicketOrderPublicView['tickets'][number]['status']>,
            ticketTypeName: itemMap.get(t.orderItemId)?.ticketTypeNameSnapshot ?? 'Entrada',
            attendeeName: att ? `${att.firstName} ${att.lastName}`.trim() : `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
            attendeeEmail: att?.email ?? order.buyerEmail,
            seatLabel: t.seatLabel ?? null,
            qrPayload,
            qrDataUrl,
        });
    }

    return {
        publicId: order.publicId,
        status: order.status as TicketOrderPublicView['status'],
        buyerName: `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
        buyerEmail: order.buyerEmail,
        subtotal: order.subtotalAmount,
        discountAmount: order.discountAmount,
        platformFee: order.platformFeeAmount,
        total: order.totalAmount,
        currency: order.currency,
        expiresAt: order.expiresAt ? order.expiresAt.toISOString() : null,
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        event: {
            title: event.title,
            slug: event.slug,
            timezone: event.timezone,
            startsAt: event.startsAt.toISOString(),
            endsAt: event.endsAt.toISOString(),
            venueName: event.venueName,
            venueAddress: event.venueAddress,
            coverImageUrl: event.coverImageUrl,
            organizerName: organizer?.displayName ?? 'Organizador',
            supportEmail: organizer?.supportEmail ?? organizer?.contactEmail ?? null,
            refundPolicyText: event.refundPolicyText,
        },
        tickets: ticketViews,
    };
}

export async function generatePublicTicketPdf(input: {
    publicId: string;
    ticketCode: string;
    accessToken?: string;
    authenticatedUserId?: string | null;
}): Promise<{ filename: string; bytes: Uint8Array }> {
    const order = await db.query.ticketOrders.findFirst({
        where: eq(ticketOrders.publicId, input.publicId.trim()),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);

    const authorizedByToken = Boolean(
        input.accessToken && verifyOrderAccessToken(order.id, order.accessTokenHash, input.accessToken),
    );
    const authorizedByUser = Boolean(input.authenticatedUserId && order.buyerUserId === input.authenticatedUserId);
    if (!authorizedByToken && !authorizedByUser) {
        throw new TicketDomainError('No autorizado.', 'ORDER_FORBIDDEN', 403);
    }
    if (order.status !== 'paid') {
        throw new TicketDomainError('La orden aún no tiene entradas emitidas.', 'ORDER_NOT_PAID', 409);
    }

    const [ticket] = await db.select()
        .from(tickets)
        .where(and(eq(tickets.orderId, order.id), eq(tickets.publicCode, input.ticketCode.trim().toUpperCase())))
        .limit(1);
    if (!ticket) throw new TicketDomainError('Entrada no encontrada.', 'TICKET_NOT_FOUND', 404);

    const [event, organizer, orderItem, tokenRow] = await Promise.all([
        db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) }),
        db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) }).then((ev) =>
            ev ? db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, ev.organizerId) }) : null,
        ),
        db.query.ticketOrderItems.findFirst({ where: eq(ticketOrderItems.id, ticket.orderItemId) }),
        db.query.ticketTokens.findFirst({ where: eq(ticketTokens.ticketId, ticket.id) }),
    ]);
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    const rawToken = tokenRow?.tokenEncrypted ? decryptTicketQrSecret(tokenRow.tokenEncrypted) : null;
    if (!rawToken) throw new TicketDomainError('No pudimos reconstruir el código QR.', 'QR_TOKEN_UNAVAILABLE', 500);

    const bytes = await generateTicketPdfBuffer({
        eventTitle: event.title,
        startsAt: event.startsAt,
        timezone: event.timezone,
        venueName: event.venueName,
        venueAddress: event.venueAddress,
        organizerName: organizer?.displayName ?? 'Organizador',
        orderPublicId: order.publicId,
        ticketCode: ticket.publicCode,
        ticketTypeName: orderItem?.ticketTypeNameSnapshot ?? 'Entrada',
        attendeeName: `${order.buyerFirstName} ${order.buyerLastName}`.trim(),
        unitPriceClp: orderItem?.unitPrice ?? 0,
        qrPayload: buildQrPayload(rawToken),
    });

    return {
        filename: `${ticket.publicCode}.pdf`,
        bytes,
    };
}

export async function refundPaidTicketOrder(input: {
    accountId: string;
    actorUserId: string;
    publicId: string;
    reason: string;
    gateway?: TicketPaymentGatewayAdapter;
}) {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const order = await db.query.ticketOrders.findFirst({
        where: and(
            eq(ticketOrders.publicId, input.publicId.trim()),
            eq(ticketOrders.accountId, input.accountId),
        ),
    });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    if (order.status !== 'paid') {
        throw new TicketDomainError('Solo se pueden reembolsar órdenes pagadas.', 'ORDER_NOT_REFUNDABLE', 409);
    }

    const [payment] = await db.select()
        .from(ticketPayments)
        .where(and(eq(ticketPayments.orderId, order.id), eq(ticketPayments.status, 'approved')))
        .limit(1);
    if (!payment) {
        throw new TicketDomainError('No se encontró un pago aprobado asociado a la orden.', 'PAYMENT_NOT_FOUND', 404);
    }

    // Impedir reembolso automático si ya hay entradas utilizadas en puerta
    const usedTickets = await db.select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'used')))
        .limit(1);
    if (usedTickets.length > 0) {
        throw new TicketDomainError(
            'Esta orden tiene entradas ya utilizadas en el acceso; no es elegible para devolución automática.',
            'TICKETS_ALREADY_USED',
            409,
        );
    }

    const event = await db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) });
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);

    let providerRefundId: string | null = null;
    if (payment.provider === 'mercadopago' && payment.providerPaymentId && order.totalAmount > 0) {
        const res = await gateway.refundPaymentTotal({
            paymentId: payment.providerPaymentId,
            organizerId: event.organizerId,
            idempotencyKey: `st-refund:${order.id}`,
        });
        providerRefundId = res?.id != null ? String(res.id) : null;
    }

    const deliveryId = await db.transaction(async (tx) => {
        const now = new Date();
        await tx.update(ticketOrders).set({
            status: 'refunded',
            refundedAt: now,
            updatedAt: now,
        }).where(eq(ticketOrders.id, order.id));

        await tx.update(ticketPayments).set({
            status: 'refunded',
            updatedAt: now,
        }).where(eq(ticketPayments.id, payment.id));

        await tx.update(tickets).set({
            status: 'refunded',
            voidedAt: now,
            voidReason: input.reason.trim(),
        }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));

        await releaseOrderSeatsTx(tx, order.id);

        await tx.insert(ticketRefunds).values({
            accountId: order.accountId,
            orderId: order.id,
            paymentId: payment.id,
            requestedByUserId: input.actorUserId,
            amount: order.totalAmount,
            currency: order.currency,
            reason: input.reason.trim(),
            status: 'approved',
            providerRefundId,
            attempts: 1,
            idempotencyKey: `st-refund:${order.id}`,
            requestedAt: now,
            completedAt: now,
        }).onConflictDoUpdate({
            target: ticketRefunds.idempotencyKey,
            set: {
                status: 'approved',
                providerRefundId,
                attempts: sql`${ticketRefunds.attempts} + 1`,
                lastError: null,
                completedAt: now,
            },
        });

        const delivery = await enqueueTicketDeliveryTx(tx, {
            accountId: order.accountId,
            orderId: order.id,
            recipientEmail: order.buyerEmail,
            kind: 'refund',
            payload: { reason: input.reason.trim() },
        });

        return delivery.id;
    });

    await logTicketAudit({
        accountId: input.accountId,
        eventId: order.eventId,
        actorUserId: input.actorUserId,
        entityType: 'order',
        entityId: order.id,
        action: 'refund',
        metadata: { publicId: order.publicId, amount: order.totalAmount, providerRefundId, reason: input.reason },
    });

    void deliverSingleTicketEmail(deliveryId);
    return { ok: true, providerRefundId };
}

export async function cancelTicketEventWithRefunds(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    reason: string;
    refundPaidOrders: boolean;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<TicketEventCancelResponse> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const trimmedReason = input.reason.trim();
    if (trimmedReason.length < 3) {
        throw new TicketDomainError('Debes indicar un motivo claro de cancelación.', 'INVALID_CANCEL_REASON', 400);
    }

    const prep = await db.transaction(async (tx) => {
        const [eventRow] = await tx.select()
            .from(ticketEvents)
            .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)))
            .limit(1)
            .for('update');

        if (!eventRow) {
            throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        }
        if (eventRow.status === 'cancelled') {
            throw new TicketDomainError('Este evento ya se encuentra cancelado.', 'EVENT_ALREADY_CANCELLED', 409);
        }

        const now = new Date();
        await tx.update(ticketEvents).set({
            status: 'cancelled',
            cancelledAt: now,
            cancellationReason: trimmedReason,
            updatedAt: now,
        }).where(eq(ticketEvents.id, eventRow.id));

        const eventOrders = await tx.select()
            .from(ticketOrders)
            .where(eq(ticketOrders.eventId, eventRow.id));

        let pendingOrdersCancelled = 0;
        let freeOrdersVoided = 0;
        const deliveryIds: string[] = [];
        const paidOrdersToProcess: Array<typeof ticketOrders.$inferSelect> = [];

        for (const order of eventOrders) {
            if (order.status === 'pending' || order.status === 'awaiting_payment' || order.status === 'payment_pending') {
                await releaseOrderReservationsTx(tx, order.id, 'released');
                await tx.update(ticketOrders).set({
                    status: 'cancelled',
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                pendingOrdersCancelled += 1;
            } else if (order.status === 'paid') {
                if (order.totalAmount === 0) {
                    await tx.update(ticketOrders).set({
                        status: 'cancelled',
                        updatedAt: now,
                    }).where(eq(ticketOrders.id, order.id));
                    await tx.update(tickets).set({
                        status: 'void',
                        voidedAt: now,
                        voidReason: `Evento cancelado: ${trimmedReason}`,
                    }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
                    const delivery = await enqueueTicketDeliveryTx(tx, {
                        accountId: order.accountId,
                        orderId: order.id,
                        recipientEmail: order.buyerEmail,
                        kind: 'event_cancelled',
                        payload: { reason: trimmedReason },
                    });
                    deliveryIds.push(delivery.id);
                    freeOrdersVoided += 1;
                } else {
                    paidOrdersToProcess.push(order);
                }
            }
        }

        return {
            eventRow,
            pendingOrdersCancelled,
            freeOrdersVoided,
            deliveryIds,
            paidOrdersToProcess,
        };
    });

    for (const deliveryId of prep.deliveryIds) {
        void deliverSingleTicketEmail(deliveryId);
    }

    const summary: TicketEventCancelSummary = {
        refundsApproved: 0,
        freeOrdersVoided: prep.freeOrdersVoided,
        pendingOrdersCancelled: prep.pendingOrdersCancelled,
        refundsReview: 0,
        skipped: [],
    };

    for (const order of prep.paidOrdersToProcess) {
        if (!input.refundPaidOrders) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Reembolso masivo omitido por el organizador' });
            continue;
        }

        const [usedTicket] = await db.select({ id: tickets.id })
            .from(tickets)
            .where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'used')))
            .limit(1);
        if (usedTicket) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Tiene entradas ya utilizadas en acceso' });
            continue;
        }

        const [payment] = await db.select()
            .from(ticketPayments)
            .where(and(eq(ticketPayments.orderId, order.id), eq(ticketPayments.status, 'approved')))
            .limit(1);

        if (!payment || payment.provider !== 'mercadopago' || !payment.providerPaymentId) {
            summary.skipped.push({ orderPublicId: order.publicId, reason: 'Sin pago electrónico elegible' });
            continue;
        }

        try {
            const refundRes = await gateway.refundPaymentTotal({
                paymentId: payment.providerPaymentId,
                organizerId: prep.eventRow.organizerId,
                idempotencyKey: `st-cancel-refund:${order.id}`,
            });
            const providerRefundId = refundRes?.id != null ? String(refundRes.id) : null;

            const cancelDeliveryId = await db.transaction(async (tx) => {
                const now = new Date();
                await tx.update(ticketOrders).set({
                    status: 'refunded',
                    refundedAt: now,
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                await tx.update(ticketPayments).set({
                    status: 'refunded',
                    updatedAt: now,
                }).where(eq(ticketPayments.id, payment.id));
                await tx.update(tickets).set({
                    status: 'refunded',
                    voidedAt: now,
                    voidReason: `Evento cancelado: ${trimmedReason}`,
                }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid')));
                await tx.insert(ticketRefunds).values({
                    accountId: order.accountId,
                    orderId: order.id,
                    paymentId: payment.id,
                    requestedByUserId: input.actorUserId,
                    amount: order.totalAmount,
                    currency: order.currency,
                    reason: `Evento cancelado: ${trimmedReason}`,
                    status: 'approved',
                    providerRefundId,
                    attempts: 1,
                    idempotencyKey: `st-cancel-refund:${order.id}`,
                    requestedAt: now,
                    completedAt: now,
                }).onConflictDoUpdate({
                    target: ticketRefunds.idempotencyKey,
                    set: {
                        status: 'approved',
                        providerRefundId,
                        completedAt: now,
                    },
                });
                const delivery = await enqueueTicketDeliveryTx(tx, {
                    accountId: order.accountId,
                    orderId: order.id,
                    recipientEmail: order.buyerEmail,
                    kind: 'event_cancelled',
                    payload: { reason: trimmedReason },
                });
                return delivery.id;
            });

            void deliverSingleTicketEmail(cancelDeliveryId);
            summary.refundsApproved += 1;
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Error al procesar reembolso en Mercado Pago';
            await db.transaction(async (tx) => {
                const now = new Date();
                await tx.update(ticketOrders).set({
                    status: 'refund_pending',
                    updatedAt: now,
                }).where(eq(ticketOrders.id, order.id));
                await tx.insert(ticketRefunds).values({
                    accountId: order.accountId,
                    orderId: order.id,
                    paymentId: payment.id,
                    requestedByUserId: input.actorUserId,
                    amount: order.totalAmount,
                    currency: order.currency,
                    reason: `Evento cancelado: ${trimmedReason}`,
                    status: 'review_required',
                    attempts: 1,
                    lastError: errorMessage,
                    idempotencyKey: `st-cancel-refund:${order.id}`,
                    requestedAt: now,
                }).onConflictDoUpdate({
                    target: ticketRefunds.idempotencyKey,
                    set: {
                        status: 'review_required',
                        attempts: sql`${ticketRefunds.attempts} + 1`,
                        lastError: errorMessage,
                    },
                });
            });
            summary.refundsReview += 1;
        }
    }

    await logTicketAudit({
        accountId: input.accountId,
        eventId: prep.eventRow.id,
        actorUserId: input.actorUserId,
        entityType: 'event',
        entityId: prep.eventRow.id,
        action: 'cancel',
        metadata: {
            reason: trimmedReason,
            refundPaidOrders: input.refundPaidOrders,
            summary,
        },
    });

    const eventView = await getOrganizerEventDetail(input.accountId, prep.eventRow.id);
    if (!eventView) {
        throw new TicketDomainError('Evento no encontrado tras cancelar.', 'EVENT_NOT_FOUND', 404);
    }

    return {
        ok: true,
        event: eventView,
        summary,
    };
}

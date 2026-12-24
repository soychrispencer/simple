import { logger } from '@simple/logger';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketOrders,
    ticketPayments,
    ticketPaymentWebhookEvents,
    tickets,
} from '../../db/schema/tickets.js';
import { verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import { refundOrderAddonsTx } from './addons.js';
import { deliverSingleTicketEmail } from './deliveries.js';
import { TicketDomainError } from './events.js';
import { fulfillPaidOrderTx, releaseOrderHoldsTx } from './fulfillment.js';
import { restockTicketsTx } from './inventory.js';
import { isPaidOrderStatus } from './pricing.js';
import { settleResaleSeller } from './resale.js';
import { issueTicketsForOrderTx } from './issuance.js';

import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import { logTicketAudit } from './utils.js';
import {
    extractMercadoPagoProviderFee,
    mercadoPagoTicketsGateway,
    sanitizeMpRawPayload,
    type TicketPaymentGatewayAdapter,
} from './payment-gateway.js';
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
                const [current] = await tx.select().from(ticketPayments)
                    .where(eq(ticketPayments.orderId, order.id)).limit(1).for('update');
                if (order.status === 'refunded' && current?.providerPaymentId === input.providerPaymentId) {
                    return { status: order.status, issuedCount: 0, deliveryIds: [] as string[] };
                }
                // Un cobro extra no puede tapar el pago que ya tiene la orden: el aviso queda fallido para revisarlo a mano.
                const hasOtherPayment = current?.status === 'approved' && current.providerPaymentId !== input.providerPaymentId;
                if (isPaidOrderStatus(order.status) || order.status === 'refunded' || order.status === 'refund_pending' || hasOtherPayment) {
                    throw new TicketDomainError(
                        `Monto o moneda inconsistentes (esperado ${order.totalAmount} ${order.currency}, recibido ${mpAmount} ${mpCurrency}).`,
                        'PAYMENT_AMOUNT_MISMATCH',
                        409,
                    );
                }

                // El dinero llegó, pero no es el de la orden: se registra lo recibido para poder devolverlo y no se entregan entradas.
                const received = {
                    providerPaymentId: input.providerPaymentId,
                    amount: mpAmount,
                    currency: mpCurrency,
                    providerFeeAmount,
                    netReceivedAmount,
                    status: 'approved',
                    providerStatusDetail: String(input.providerPayload.status_detail ?? ''),
                    confirmedVia: input.confirmedVia,
                    rawResponse: sanitized,
                    confirmedAt: new Date(),
                    updatedAt: new Date(),
                };
                if (current) await tx.update(ticketPayments).set(received).where(eq(ticketPayments.id, current.id));
                else await tx.insert(ticketPayments).values({ accountId: order.accountId, orderId: order.id, provider: input.provider, ...received });
                await releaseOrderHoldsTx(tx, order);
                await tx.update(ticketOrders)
                    .set({ status: 'payment_review', updatedAt: new Date() })
                    .where(eq(ticketOrders.id, order.id));
                return {
                    status: 'payment_review', issuedCount: 0, deliveryIds: [] as string[],
                    mismatch: order.status === 'payment_review' ? null : {
                        accountId: order.accountId, eventId: order.eventId, publicId: order.publicId,
                        expected: order.totalAmount, received: mpAmount, currency: mpCurrency,
                    },
                };
            }

            // Un aviso repetido no debe revivir una orden ya devuelta.
            if (order.status === 'refunded') return { status: order.status, issuedCount: 0, deliveryIds: [] as string[] };
            if (isPaidOrderStatus(order.status)) {
                const existing = await issueTicketsForOrderTx(tx, order.id);
                return { status: order.status, issuedCount: existing.length, deliveryIds: [] as string[] };
            }

            const existingPaymentByOrder = await tx.select()
                .from(ticketPayments)
                .where(eq(ticketPayments.orderId, order.id))
                .limit(1)
                .for('update');

            if (existingPaymentByOrder.length > 0) {
                await tx.update(ticketPayments).set({
                    providerPaymentId: input.providerPaymentId,
                    amount: order.totalAmount,
                    currency: order.currency,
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

            // Si el pago llegó tarde se vuelven a tomar los cupos; sin cupo queda en revisión.
            const fulfilled = await fulfillPaidOrderTx(tx, order.id);
            if (!fulfilled.ok) return { status: 'payment_review', issuedCount: 0, deliveryIds: [] as string[] };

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

            return { status: 'paid', issuedCount: fulfilled.issued.length, deliveryIds: fulfilled.deliveryIds, resaleListingId: fulfilled.resaleListingId };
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
                    refundedAmount: order.totalAmount,
                    refundedAt: new Date(),
                    updatedAt: new Date(),
                }).where(eq(ticketOrders.id, order.id));
                const refundedTickets = await tx.update(tickets).set({
                    status: 'refunded',
                    voidedAt: new Date(),
                    voidReason: 'Reembolsado en Mercado Pago',
                }).where(and(eq(tickets.orderId, order.id), eq(tickets.status, 'valid'))).returning();
                await restockTicketsTx(tx, order.eventId, refundedTickets);
                await refundOrderAddonsTx(tx, order.id);
            }
            return { status: order.status, issuedCount: 0, deliveryIds: [] as string[] };
        }

        if (mpStatus === 'rejected' || mpStatus === 'cancelled') {
            await tx.update(ticketPayments).set({
                providerPaymentId: input.providerPaymentId,
                status: mpStatus === 'cancelled' ? 'voided' : 'rejected',
                providerStatusDetail: String(input.providerPayload.status_detail ?? ''),
                rawResponse: sanitized,
                updatedAt: new Date(),
            }).where(eq(ticketPayments.orderId, order.id));
            return { status: order.status, issuedCount: 0, deliveryIds: [] as string[] };
        }

        // Pendiente / en proceso
        if (order.status === 'awaiting_payment' || order.status === 'pending') {
            await tx.update(ticketOrders).set({
                status: 'payment_pending',
                updatedAt: new Date(),
            }).where(eq(ticketOrders.id, order.id));
        }

        return { status: 'payment_pending', issuedCount: 0, deliveryIds: [] as string[] };
    });

    if ('mismatch' in result && result.mismatch) {
        const { accountId, eventId, ...metadata } = result.mismatch;
        logger.error('[simpletickets] Pago por un monto distinto al de la orden', undefined, metadata);
        await logTicketAudit({
            accountId, eventId, entityType: 'order', entityId: input.orderId, action: 'payment_amount_mismatch',
            metadata: { ...metadata, providerPaymentId: input.providerPaymentId },
        });
    }
    for (const id of result.deliveryIds) void deliverSingleTicketEmail(id);
    if ('resaleListingId' in result && result.resaleListingId) void settleResaleSeller(result.resaleListingId);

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
    // Sin id propio no se puede distinguir un aviso repetido de un cambio de estado: se procesa siempre.
    const externalEventId = body.id != null ? String(body.id) : null;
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

    const [insertedEvent] = await db.insert(ticketPaymentWebhookEvents).values({
        provider: 'mercadopago',
        // Un aviso falso no debe ocupar el id del verdadero.
        externalEventId: signatureValid ? externalEventId : null,
        topic,
        signatureValid,
        orderId: resolvedOrder?.id ?? null,
        payload: body,
        processingStatus: signatureValid ? 'received' : 'ignored',
        errorMessage: signatureValid ? null : 'Firma inválida de webhook',
    }).onConflictDoNothing().returning();

    // Un aviso repetido solo se descarta si ya terminó bien; si falló, el reintento lo vuelve a procesar.
    const webhookEvent = insertedEvent ?? (externalEventId ? await db.query.ticketPaymentWebhookEvents.findFirst({
        where: and(
            eq(ticketPaymentWebhookEvents.provider, 'mercadopago'),
            eq(ticketPaymentWebhookEvents.externalEventId, externalEventId),
        ),
    }) : undefined);
    const alreadyHandled = !insertedEvent && webhookEvent?.signatureValid === true
        && ['processed', 'ignored'].includes(webhookEvent.processingStatus);
    if (!webhookEvent || alreadyHandled) {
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
            errorMessage: null,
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

export async function confirmManualBankTransferOrder(input: {
    accountId: string;
    actorUserId: string;
    publicId: string;
}): Promise<{ ok: true; alreadyPaid: boolean; publicId: string }> {
    const order = await db.query.ticketOrders.findFirst({
        where: and(
            eq(ticketOrders.publicId, input.publicId.trim()),
            eq(ticketOrders.accountId, input.accountId),
        ),
    });
    if (!order) {
        throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    }
    if (order.paymentMethod !== 'bank_transfer') {
        throw new TicketDomainError(
            'Esta orden no corresponde a una transferencia bancaria manual.',
            'NOT_A_BANK_TRANSFER',
            409,
        );
    }
    if (order.status === 'paid') {
        return { ok: true, alreadyPaid: true, publicId: order.publicId };
    }
    if (order.status !== 'awaiting_payment' && order.status !== 'pending') {
        throw new TicketDomainError(
            `No se puede confirmar una orden en estado "${order.status}".`,
            'ORDER_NOT_CONFIRMABLE',
            409,
        );
    }

    const txResult = await db.transaction(async (tx) => {
        const [locked] = await tx.select()
            .from(ticketOrders)
            .where(eq(ticketOrders.id, order.id))
            .for('update');
        if (!locked) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
        if (isPaidOrderStatus(locked.status)) {
            return { alreadyPaid: true, deliveryIds: [] as string[] };
        }
        // Pudo vencer mientras se confirmaba.
        if (locked.status !== 'awaiting_payment' && locked.status !== 'pending') {
            throw new TicketDomainError('La orden venció o cambió de estado. Actualiza la página.', 'ORDER_NOT_CONFIRMABLE', 409);
        }

        const now = new Date();

        const existingPay = await tx.query.ticketPayments.findFirst({
            where: eq(ticketPayments.orderId, locked.id),
        });
        if (existingPay) {
            await tx.update(ticketPayments).set({
                status: 'approved',
                providerFeeAmount: 0,
                netReceivedAmount: locked.totalAmount,
                confirmedVia: 'manual_transfer',
                confirmedAt: now,
                updatedAt: now,
            }).where(eq(ticketPayments.id, existingPay.id));
        } else {
            await tx.insert(ticketPayments).values({
                accountId: locked.accountId,
                orderId: locked.id,
                provider: 'bank_transfer',
                amount: locked.totalAmount,
                providerFeeAmount: 0,
                netReceivedAmount: locked.totalAmount,
                currency: locked.currency,
                status: 'approved',
                confirmedVia: 'manual_transfer',
                confirmedAt: now,
            });
        }

        const fulfilled = await fulfillPaidOrderTx(tx, locked.id);
        if (!fulfilled.ok) throw new TicketDomainError(fulfilled.reason, 'ORDER_NOT_CONFIRMABLE', 409);
        return { alreadyPaid: false, deliveryIds: fulfilled.deliveryIds };
    });

    if (!txResult.alreadyPaid) {
        for (const id of txResult.deliveryIds) void deliverSingleTicketEmail(id);
        void dispatchTicketWebhookEvent({
            accountId: order.accountId,
            eventName: 'order.paid',
            data: {
                eventId: order.eventId,
                orderPublicId: order.publicId,
                totalAmount: order.totalAmount,
                buyerEmail: order.buyerEmail,
                paymentMethod: 'bank_transfer',
            },
        });
        await logTicketAudit({
            accountId: order.accountId,
            actorUserId: input.actorUserId,
            entityType: 'order',
            entityId: order.id,
            action: 'confirm_manual_transfer',
            metadata: { publicId: order.publicId, totalAmount: order.totalAmount },
        });
    }

    return { ok: true, alreadyPaid: txResult.alreadyPaid, publicId: order.publicId };
}

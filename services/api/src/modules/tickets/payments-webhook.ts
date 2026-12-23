import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketPayments,
    ticketPaymentWebhookEvents,
    tickets,
    ticketTokens,
} from '../../db/schema/tickets.js';
import { verifyMercadoPagoWebhookSignature } from '../mercadopago/service.js';
import { deliverSingleTicketEmail, enqueueTicketDeliveryTx } from './deliveries.js';
import { TicketDomainError } from './events.js';
import { confirmOrderReservationsTx, releaseOrderReservationsTx } from './inventory.js';
import { generateQrDataUrl, generateTicketPdfBuffer, issueTicketsForOrderTx } from './issuance.js';
import { confirmOrderSeatsTx, releaseOrderSeatsTx } from './seatmaps-and-waitlist.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import {
    buildQrPayload,
    decryptTicketQrSecret,
    logTicketAudit,
    verifyOrderAccessToken,
} from './utils.js';
import type { TicketOrderPublicView } from '@simple/types';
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
        errorMessage: signatureValid ? null : 'Firma invÃ¡lida de webhook',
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
        return { ok: false, statusCode: 401, message: 'Firma de webhook invÃ¡lida.' };
    }

    if (!dataId || (topic && topic !== 'payment')) {
        await db.update(ticketPaymentWebhookEvents)
            .set({ processingStatus: 'ignored', processedAt: new Date() })
            .where(eq(ticketPaymentWebhookEvents.id, webhookEvent.id));
        return { ok: true, statusCode: 200, message: 'NotificaciÃ³n no correspondiente a pago.' };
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
            errorMessage: 'No se pudo asociar la notificaciÃ³n a una orden existente.',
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
        paymentMethod: (order.paymentMethod || 'mercadopago') as TicketOrderPublicView['paymentMethod'],
        transferReference: order.transferReference ?? null,
        bankTransferInstructions: order.paymentMethod === 'bank_transfer'
            ? (organizer?.bankTransferInstructions ?? null)
            : null,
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
        throw new TicketDomainError('La orden aÃºn no tiene entradas emitidas.', 'ORDER_NOT_PAID', 409);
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
    if (!rawToken) throw new TicketDomainError('No pudimos reconstruir el cÃ³digo QR.', 'QR_TOKEN_UNAVAILABLE', 500);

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
        if (locked.status === 'paid') {
            return { alreadyPaid: true, deliveryId: null as string | null };
        }

        await confirmOrderReservationsTx(tx, locked.id, locked.eventId);
        await confirmOrderSeatsTx(tx, locked.id);

        const now = new Date();
        await tx.update(ticketOrders).set({
            status: 'paid',
            paidAt: now,
            updatedAt: now,
        }).where(eq(ticketOrders.id, locked.id));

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

        await issueTicketsForOrderTx(tx, locked.id);
        const delivery = await enqueueTicketDeliveryTx(tx, {
            accountId: locked.accountId,
            orderId: locked.id,
            recipientEmail: locked.buyerEmail,
            kind: 'confirmation_tickets',
        });
        return { alreadyPaid: false, deliveryId: delivery.id };
    });

    if (!txResult.alreadyPaid) {
        if (txResult.deliveryId) {
            void deliverSingleTicketEmail(txResult.deliveryId);
        }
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

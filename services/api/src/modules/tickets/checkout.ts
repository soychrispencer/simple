import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketPayments,
    ticketPromoters,
} from '../../db/schema/tickets.js';
import { deliverSingleTicketEmail } from './deliveries.js';
import { TicketDomainError } from './events.js';
import { fulfillPaidOrderTx, releaseOrderHoldsTx } from './fulfillment.js';
import { releaseExpiredTicketReservations, reserveTicketInventoryTx } from './inventory.js';
import { getValidOrganizerMpAccessToken } from './organizers.js';
import { useAccessPassTx } from './access-requests.js';
import { reserveOrderAddonsTx } from './addons.js';
import { normalizeTrafficSource } from './analytics.js';
import { priceCheckout } from './checkout-pricing.js';
import { assertBuyerLimitTx, listOrderTypeIds, reserveSelectedSeatsTx, validateCheckout } from './checkout-rules.js';
import { resolveEventSettings } from './pricing.js';
import { finishQueueTurn } from './queue.js';
import { reserveResaleListingTx, settleResaleSeller } from './resale.js';
import { dispatchTicketWebhookEvent } from './transfers-and-webhooks.js';
import {
    computeOrderAccessToken,
    generateOpaqueToken,
    formatClp,
    generatePublicCode,
    resolveTicketsAppOrigin,
} from './utils.js';
import type {
    CreateTicketCheckoutInput,
    TicketCheckoutResponse,
} from '@simple/types';
import {
    mercadoPagoTicketsGateway,
    RESERVATION_TTL_MINUTES,
    type TicketPaymentGatewayAdapter,
} from './payment-gateway.js';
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


export async function createTicketCheckout(input: {
    eventSlug: string;
    payload: CreateTicketCheckoutInput;
    buyerUserId?: string | null;
    originHeader?: string | null;
    gateway?: TicketPaymentGatewayAdapter;
}): Promise<TicketCheckoutResponse> {
    const gateway = input.gateway ?? mercadoPagoTicketsGateway;
    const appOrigin = resolveTicketsAppOrigin();
    const payload = input.payload;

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

    const settings = resolveEventSettings(event.settings);
    const { parentOrderId, isResale, seatIds } = await validateCheckout(event, settings, payload);

    const requestedPaymentMethod = input.payload.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'mercadopago';
    if (requestedPaymentMethod === 'bank_transfer' && !organizer.acceptsBankTransfer) {
        throw new TicketDomainError(
            'Este organizador no tiene habilitado el pago por transferencia bancaria.',
            'BANK_TRANSFER_DISABLED',
            409,
        );
    }

    const { firstName, lastName } = splitBuyerName(input.payload);
    const buyerEmail = input.payload.buyerEmail.trim().toLowerCase();
    const ttlMs = requestedPaymentMethod === 'bank_transfer'
        ? 24 * 60 * 60_000
        : RESERVATION_TTL_MINUTES * 60_000;
    const expiresAt = new Date(Date.now() + ttlMs);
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
            paymentMethod: requestedPaymentMethod,
            transferReference: input.payload.transferReference?.trim() || null,
            status: 'pending',
            channel: isResale ? 'resale' : parentOrderId ? 'addons' : 'online',
            trafficSource: normalizeTrafficSource(payload.trafficSource),
            buyerExtraData: {
                ...(payload.answers ? { answers: payload.answers } : {}),
                ...(payload.attendees?.length ? { attendees: payload.attendees } : {}),
                ...(seatIds.length ? { seatIds } : {}),
                ...(parentOrderId ? { parentOrderId } : {}),
            },
            idempotencyKey: input.payload.idempotencyKey.trim(),
            expiresAt,
        }).returning();

        let lines: Array<{ ticketTypeId: string; subtotal: number }>;
        if (isResale) {
            const price = await reserveResaleListingTx(tx, { eventId: event.id, orderId: order.id, listingId: payload.resaleListingId!, expiresAt });
            lines = [{ ticketTypeId: '', subtotal: price }];
        } else if (parentOrderId) {
            lines = [];
        } else {
            await assertBuyerLimitTx(tx, event.id, settings, buyerEmail, order.id, payload.items);
            const reservedItems = await reserveTicketInventoryTx(tx, { eventId: event.id, orderId: order.id, items: payload.items, expiresAt });
            await useAccessPassTx(tx, {
                eventId: event.id,
                orderId: order.id,
                pass: payload.accessPass,
                items: reservedItems.filter((i) => i.ticketType.requiresApproval).map((i) => ({ ticketTypeId: i.ticketType.id, quantity: i.quantity })),
            });
            await reserveSelectedSeatsTx(tx, { eventId: event.id, orderId: order.id, seatIds, reservedItems, settings, expiresAt });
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
            lines = reservedItems.map((i) => ({ ticketTypeId: i.ticketType.id, subtotal: i.subtotal }));
        }
        const addonsAmount = await reserveOrderAddonsTx(tx, {
            eventId: event.id,
            orderId: order.id,
            items: payload.addons ?? [],
            ticketTypeIds: parentOrderId ? await listOrderTypeIds(tx, parentOrderId) : lines.map((l) => l.ticketTypeId),
        });
        const priced = await priceCheckout(tx, {
            event,
            lines,
            addonsAmount,
            // La reventa se paga al precio publicado, sin descuentos.
            payload: { ...payload, buyerEmail, ...(isResale ? { couponCode: null, referralCode: null, donationAmount: 0 } : {}) },
            lock: true,
        });
        if (payload.expectedTotal != null && payload.expectedTotal !== priced.totalAmount) {
            throw new TicketDomainError(
                `El precio cambió mientras comprabas: el total ahora es ${formatClp(priced.totalAmount)}. Revísalo y vuelve a confirmar.`,
                'PRICE_CHANGED',
                409,
            );
        }
        const { subtotalAmount, discountAmount, totalAmount } = priced;
        const donationAmount = subtotalAmount - addonsAmount - lines.reduce((sum, l) => sum + l.subtotal, 0);
        let promoterId: string | null = null;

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

        const isFreeOrder = totalAmount === 0;
        const resolvedPaymentMethod = isFreeOrder ? 'free' : requestedPaymentMethod;
        const [updatedOrder] = await tx.update(ticketOrders).set({
            couponId: priced.couponId,
            giftCardId: priced.giftCardId,
            giftCardAmount: priced.giftCardAmount,
            referredByOrderId: priced.referredByOrderId,
            addonsAmount,
            donationAmount,
            promoterId,
            subtotalAmount,
            discountAmount,
            platformFeeAmount: 0,
            totalAmount,
            paymentMethod: resolvedPaymentMethod,
            status: 'awaiting_payment',
            updatedAt: new Date(),
        }).where(eq(ticketOrders.id, order.id)).returning();

        let deliveryIds: string[] = [];
        let resaleListingId: string | null = null;
        if (isFreeOrder) {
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
            const fulfilled = await fulfillPaidOrderTx(tx, order.id);
            if (!fulfilled.ok) throw new TicketDomainError(fulfilled.reason, 'FULFILLMENT_FAILED', 409);
            deliveryIds = fulfilled.deliveryIds;
            resaleListingId = fulfilled.resaleListingId;
        } else if (resolvedPaymentMethod === 'bank_transfer') {
            await tx.insert(ticketPayments).values({
                accountId: event.accountId,
                orderId: order.id,
                provider: 'bank_transfer',
                amount: totalAmount,
                providerFeeAmount: 0,
                netReceivedAmount: totalAmount,
                currency: event.currency || 'CLP',
                status: 'pending',
            });
        }

        return { order: updatedOrder, isFreeOrder, isBankTransfer: resolvedPaymentMethod === 'bank_transfer', deliveryIds, resaleListingId };
    });

    const orderAccessToken = computeOrderAccessToken(txResult.order.id, txResult.order.accessTokenHash);
    await finishQueueTurn(event.id, payload.queueToken);
    if (txResult.resaleListingId) void settleResaleSeller(txResult.resaleListingId);

    if (txResult.isFreeOrder) {
        for (const id of txResult.deliveryIds) void deliverSingleTicketEmail(id);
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

    if (txResult.isBankTransfer) {
        return {
            ok: true,
            checkoutUrl: null,
            order: {
                publicId: txResult.order.publicId,
                accessToken: orderAccessToken,
                expiresAt: expiresAt.toISOString(),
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
            const [locked] = await tx.select().from(ticketOrders).where(eq(ticketOrders.id, txResult.order.id)).for('update');
            if (locked) await releaseOrderHoldsTx(tx, locked);
            await tx.update(ticketOrders)
                .set({ status: 'failed', updatedAt: new Date() })
                .where(eq(ticketOrders.id, txResult.order.id));
        }).catch(() => {});
        throw error;
    }
}

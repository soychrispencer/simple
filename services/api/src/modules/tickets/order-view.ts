import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketAttendees,
    ticketDeliveries,
    ticketEvents,
    ticketOrderAddons,
    ticketOrderItems,
    ticketOrders,
    ticketOrganizers,
    ticketRefundRequests,
    ticketResaleListings,
    ticketReviews,
    tickets,
    ticketTokens,
    ticketTransfers,
    ticketWalletMovements,
} from '../../db/schema/tickets.js';
import { formatPersonName, generateQrDataUrl, generateTicketPdfBuffer } from './issuance.js';
import { requireOrderAccess, requireTicketAccess } from './order-access.js';
import { isPaidOrderStatus, resolveEventSettings } from './pricing.js';
import { buildQrPayload, decryptTicketQrSecret, deriveDynamicQrKey, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type { TicketEventSettings, TicketOrderPublicView, TicketSinglePublicView } from '@simple/types';

type EventRow = typeof ticketEvents.$inferSelect;
type OrderRow = typeof ticketOrders.$inferSelect;
type TicketRow = typeof tickets.$inferSelect;

/** Momento en que se muestran los QR; null si ya están disponibles. */
export function getQrReleaseAt(event: Pick<EventRow, 'startsAt'>, settings: TicketEventSettings, now = new Date()): Date | null {
    if (settings.qrReleaseHours == null) return null;
    const at = new Date(event.startsAt.getTime() - settings.qrReleaseHours * 3_600_000);
    return at > now ? at : null;
}

/** Datos de QR que puede ver el titular: fijo, dinámico, o nada si no corresponde mostrarlo. */
async function buildQrFields(ticket: TicketRow, tokenEncrypted: string | null | undefined, settings: TicketEventSettings, releaseAt: Date | null) {
    const rawToken = ['valid', 'used'].includes(ticket.status) && !releaseAt && tokenEncrypted ? decryptTicketQrSecret(tokenEncrypted) : null;
    if (!rawToken) return { qrPayload: null, qrDataUrl: null, dynamicKey: null };
    if (settings.dynamicQr) return { qrPayload: null, qrDataUrl: null, dynamicKey: deriveDynamicQrKey(rawToken) };
    const qrPayload = buildQrPayload(rawToken);
    return { qrPayload, qrDataUrl: await generateQrDataUrl(qrPayload), dynamicKey: null };
}

function mapOrderEvent(event: EventRow, organizer: typeof ticketOrganizers.$inferSelect | undefined, settings: TicketEventSettings, paid: boolean): TicketOrderPublicView['event'] {
    return {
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
        attendeeInfo: event.attendeeInfo,
        modality: event.modality as TicketOrderPublicView['event']['modality'],
        onlineAccessUrl: paid && event.status !== 'cancelled' ? event.onlineAccessUrl : null,
        cancelled: event.status === 'cancelled',
        ended: event.endsAt <= new Date(),
        dynamicQr: settings.dynamicQr,
    };
}

/** Se puede pedir devolución hasta el plazo del evento, o hasta el inicio si cambió la fecha o el lugar. */
export async function canRequestRefund(order: OrderRow, event: EventRow, settings: TicketEventSettings): Promise<boolean> {
    if (!isPaidOrderStatus(order.status) || order.totalAmount + order.giftCardAmount === 0) return false;
    const now = Date.now();
    if (event.startsAt.getTime() <= now || event.status === 'cancelled') return false;
    if (settings.refundRequestsEnabled && event.startsAt.getTime() - settings.refundDeadlineHours * 3_600_000 > now) return true;
    const [changed] = await db.select({ id: ticketDeliveries.id }).from(ticketDeliveries)
        .where(and(eq(ticketDeliveries.orderId, order.id), eq(ticketDeliveries.kind, 'event_changed'))).limit(1);
    return Boolean(changed);
}

export async function getPublicTicketOrderView(input: {
    publicId: string;
    accessToken?: string;
    authenticatedUserId?: string | null;
}): Promise<TicketOrderPublicView | null> {
    const order = await requireOrderAccess(input);
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, order.eventId)).limit(1);
    if (!event) return null;
    const settings = resolveEventSettings(event.settings);
    const paid = isPaidOrderStatus(order.status);

    const [organizer, rows, items, attendees, addonRows, [refundRequest], [review], [friends]] = await Promise.all([
        db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) }),
        db.select({ ticket: tickets, tokenEncrypted: ticketTokens.tokenEncrypted }).from(tickets)
            .leftJoin(ticketTokens, eq(ticketTokens.ticketId, tickets.id))
            .where(eq(tickets.orderId, order.id)).orderBy(asc(tickets.createdAt), asc(tickets.publicCode)),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.orderId, order.id)),
        db.select().from(ticketAttendees).where(eq(ticketAttendees.orderId, order.id)),
        listOrderAddonRows(order.id),
        db.select().from(ticketRefundRequests).where(eq(ticketRefundRequests.orderId, order.id)).orderBy(desc(ticketRefundRequests.createdAt)).limit(1),
        db.select().from(ticketReviews).where(eq(ticketReviews.orderId, order.id)).limit(1),
        db.select({ count: sql<number>`COUNT(*)::int` }).from(ticketOrders)
            .where(and(eq(ticketOrders.referredByOrderId, order.id), inArray(ticketOrders.status, ['paid', 'partially_refunded']))),
    ]);
    const ticketIds = rows.map((r) => r.ticket.id);
    const [transfers, listings, wallets] = ticketIds.length === 0 ? [[], [], []] : await Promise.all([
        db.select().from(ticketTransfers).where(inArray(ticketTransfers.ticketId, ticketIds)).orderBy(asc(ticketTransfers.transferredAt)),
        db.select().from(ticketResaleListings).where(and(inArray(ticketResaleListings.ticketId, ticketIds), inArray(ticketResaleListings.status, ['active', 'reserved']))),
        settings.cashlessEnabled
            ? db.select({ ticketId: ticketWalletMovements.ticketId, balance: sql<number>`SUM(${ticketWalletMovements.amount})::int` })
                .from(ticketWalletMovements).where(inArray(ticketWalletMovements.ticketId, ticketIds)).groupBy(ticketWalletMovements.ticketId)
            : [],
    ]);
    const lastTransfer = new Map(transfers.map((t) => [t.ticketId, t]));
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const attendeeMap = new Map(attendees.map((a) => [a.id, a]));
    const releaseAt = getQrReleaseAt(event, settings);

    const ticketViews: TicketOrderPublicView['tickets'] = [];
    for (const { ticket, tokenEncrypted } of rows) {
        const transfer = lastTransfer.get(ticket.id);
        const givenAway = Boolean(transfer && transfer.toEmail.toLowerCase() !== order.buyerEmail.toLowerCase());
        const listing = listings.find((l) => l.ticketId === ticket.id);
        const attendee = attendeeMap.get(ticket.attendeeId);
        ticketViews.push({
            id: ticket.id,
            code: ticket.publicCode,
            status: ticket.status as NonNullable<TicketOrderPublicView['tickets'][number]['status']>,
            ticketTypeName: itemMap.get(ticket.orderItemId)?.ticketTypeNameSnapshot ?? 'Entrada',
            attendeeName: attendee ? formatPersonName(attendee.firstName, attendee.lastName) : formatPersonName(order.buyerFirstName, order.buyerLastName),
            attendeeEmail: attendee?.email ?? order.buyerEmail,
            seatLabel: ticket.seatLabel ?? null,
            // Quien transfirió ya no ve el QR: pertenece al nuevo titular.
            ...(givenAway ? { qrPayload: null, qrDataUrl: null, dynamicKey: null } : await buildQrFields(ticket, tokenEncrypted, settings, releaseAt)),
            price: itemMap.get(ticket.orderItemId)?.unitPrice ?? 0,
            walletBalance: settings.cashlessEnabled ? (wallets.find((w) => w.ticketId === ticket.id)?.balance ?? 0) : null,
            transferredTo: givenAway ? transfer!.toName : null,
            resale: listing ? { id: listing.id, status: listing.status as 'active' | 'reserved', price: listing.priceAmount } : null,
        });
    }

    const open = !['cancelled', 'completed'].includes(event.status) && event.startsAt > new Date();
    const ended = event.endsAt <= new Date();
    const isTicketOrder = order.channel !== 'addons';
    return {
        publicId: order.publicId,
        status: order.status as TicketOrderPublicView['status'],
        buyerName: formatPersonName(order.buyerFirstName, order.buyerLastName),
        buyerEmail: order.buyerEmail,
        subtotal: order.subtotalAmount,
        discountAmount: order.discountAmount,
        platformFee: order.platformFeeAmount,
        total: order.totalAmount,
        currency: order.currency,
        paymentMethod: (order.paymentMethod || 'mercadopago') as TicketOrderPublicView['paymentMethod'],
        transferReference: order.transferReference ?? null,
        bankTransferInstructions: order.paymentMethod === 'bank_transfer' ? (organizer?.bankTransferInstructions ?? null) : null,
        expiresAt: order.expiresAt ? order.expiresAt.toISOString() : null,
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
        refundedAmount: order.refundedAmount,
        donationAmount: order.donationAmount,
        giftCardAmount: order.giftCardAmount,
        qrReleaseAt: paid && releaseAt ? releaseAt.toISOString() : null,
        referral: paid && isTicketOrder && open && settings.referralEnabled && order.referralCode ? {
            code: order.referralCode,
            url: `${resolveTicketsAppOrigin()}/evento/${event.slug}?amigo=${order.referralCode}`,
            friendPercent: settings.referralFriendPercent,
            goal: settings.referralGoal,
            reward: settings.referralReward,
            friends: friends?.count ?? 0,
        } : null,
        event: mapOrderEvent(event, organizer, settings, paid),
        addons: addonRows,
        actions: {
            transfer: paid && open && settings.allowTransfers,
            resale: paid && open && settings.allowResale,
            refundRequest: isTicketOrder && ticketViews.some((t) => t.status === 'valid' && !t.transferredTo && !t.resale) && !['pending', 'processing'].includes(refundRequest?.status ?? '') && await canRequestRefund(order, event, settings),
            review: paid && isTicketOrder && ended && !review,
            certificate: paid && ended && settings.certificateEnabled,
            googleWallet: false,
        },
        refundRequest: refundRequest ? {
            status: refundRequest.status as 'pending' | 'processing' | 'approved' | 'rejected',
            note: refundRequest.responseNote,
            createdAt: refundRequest.createdAt.toISOString(),
        } : null,
        review: review ? { rating: review.rating, comment: review.comment } : null,
        tickets: ticketViews,
    };
}

/** Adicionales de la orden y los comprados después para esa misma orden. */
export async function listOrderAddonRows(orderId: string): Promise<NonNullable<TicketOrderPublicView['addons']>> {
    const rows = await db.select({ addon: ticketOrderAddons }).from(ticketOrderAddons)
        .innerJoin(ticketOrders, eq(ticketOrders.id, ticketOrderAddons.orderId))
        .where(sql`${ticketOrders.id} = ${orderId} OR (${ticketOrders.channel} = 'addons' AND ${ticketOrders.buyerExtraData}->>'parentOrderId' = ${orderId} AND ${ticketOrders.status} IN ('paid', 'partially_refunded'))`)
        .orderBy(asc(ticketOrderAddons.createdAt));
    return rows.map(({ addon }) => ({
        id: addon.id, name: addon.nameSnapshot, quantity: addon.quantity, redeemed: addon.redeemedQuantity, subtotal: addon.subtotalAmount, status: addon.status,
    }));
}

export async function getSingleTicketView(code: string, token?: string | null): Promise<TicketSinglePublicView> {
    const row = await requireTicketAccess(code, token);
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, row.ticket.eventId));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const settings = resolveEventSettings(event.settings);
    const [organizer, [attendee], [item]] = await Promise.all([
        db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event.organizerId) }),
        db.select().from(ticketAttendees).where(eq(ticketAttendees.id, row.ticket.attendeeId)),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.id, row.ticket.orderItemId)),
    ]);
    const releaseAt = getQrReleaseAt(event, settings);
    const open = !['cancelled', 'completed'].includes(event.status) && event.startsAt > new Date();
    return {
        event: mapOrderEvent(event, organizer, settings, ['valid', 'used'].includes(row.ticket.status)),
        ticket: {
            id: row.ticket.id,
            code: row.ticket.publicCode,
            status: row.ticket.status as TicketSinglePublicView['ticket']['status'],
            ticketTypeName: item?.ticketTypeNameSnapshot ?? 'Entrada',
            attendeeName: attendee ? formatPersonName(attendee.firstName, attendee.lastName) : null,
            seatLabel: row.ticket.seatLabel ?? null,
            ...await buildQrFields(row.ticket, row.token.tokenEncrypted, settings, releaseAt),
        },
        qrReleaseAt: releaseAt ? releaseAt.toISOString() : null,
        actions: {
            transfer: open && settings.allowTransfers && row.ticket.status === 'valid',
            certificate: settings.certificateEnabled && event.endsAt <= new Date() && ['valid', 'used'].includes(row.ticket.status),
        },
    };
}

/** Localiza una entrada para su PDF o certificado, ya sea desde la orden o desde el enlace individual. */
export async function loadTicketDocument(input: { publicId?: string; ticketCode: string; accessToken?: string | null; authenticatedUserId?: string | null }) {
    let ticket: TicketRow;
    let order: OrderRow;
    if (input.publicId) {
        order = await requireOrderAccess({ publicId: input.publicId, accessToken: input.accessToken, authenticatedUserId: input.authenticatedUserId });
        const [found] = await db.select().from(tickets).where(and(eq(tickets.orderId, order.id), eq(tickets.publicCode, input.ticketCode.trim().toUpperCase())));
        if (!found) throw new TicketDomainError('Entrada no encontrada.', 'TICKET_NOT_FOUND', 404);
        ticket = found;
        const [transfer] = await db.select().from(ticketTransfers).where(eq(ticketTransfers.ticketId, ticket.id)).orderBy(desc(ticketTransfers.transferredAt)).limit(1);
        if (transfer && transfer.toEmail.toLowerCase() !== order.buyerEmail.toLowerCase()) {
            throw new TicketDomainError('Esta entrada ahora pertenece a otra persona.', 'TICKET_TRANSFERRED', 403);
        }
    } else {
        ({ ticket, order } = await requireTicketAccess(input.ticketCode, input.accessToken));
    }
    const [[event], [item], [attendee], [token]] = await Promise.all([
        db.select().from(ticketEvents).where(eq(ticketEvents.id, ticket.eventId)),
        db.select().from(ticketOrderItems).where(eq(ticketOrderItems.id, ticket.orderItemId)),
        db.select().from(ticketAttendees).where(eq(ticketAttendees.id, ticket.attendeeId)),
        db.select().from(ticketTokens).where(eq(ticketTokens.ticketId, ticket.id)),
    ]);
    const organizer = await db.query.ticketOrganizers.findFirst({ where: eq(ticketOrganizers.id, event!.organizerId) });
    return { ticket, order, event: event!, item, token, organizer, settings: resolveEventSettings(event!.settings), attendeeName: attendee ? formatPersonName(attendee.firstName, attendee.lastName) : 'Asistente' };
}

export async function generatePublicTicketPdf(input: Parameters<typeof loadTicketDocument>[0]): Promise<{ filename: string; bytes: Uint8Array }> {
    const doc = await loadTicketDocument(input);
    if (!['valid', 'used'].includes(doc.ticket.status)) throw new TicketDomainError('Esta entrada ya no es válida.', 'TICKET_NOT_VALID', 409);
    if (doc.settings.dynamicQr) throw new TicketDomainError('Este evento usa un QR que cambia solo: muéstralo desde tu teléfono.', 'DYNAMIC_QR_ONLY', 409);
    if (getQrReleaseAt(doc.event, doc.settings)) throw new TicketDomainError('Los códigos QR todavía no se liberan para este evento.', 'QR_NOT_RELEASED', 409);
    const rawToken = doc.token?.tokenEncrypted ? decryptTicketQrSecret(doc.token.tokenEncrypted) : null;
    if (!rawToken) throw new TicketDomainError('No pudimos reconstruir el código QR.', 'QR_TOKEN_UNAVAILABLE', 500);
    const bytes = await generateTicketPdfBuffer({
        eventTitle: doc.event.title,
        startsAt: doc.event.startsAt,
        timezone: doc.event.timezone,
        venueName: doc.event.venueName,
        venueAddress: doc.event.venueAddress,
        organizerName: doc.organizer?.displayName ?? 'Organizador',
        orderPublicId: doc.order.publicId,
        ticketCode: doc.ticket.publicCode,
        ticketTypeName: [doc.item?.ticketTypeNameSnapshot ?? 'Entrada', doc.ticket.seatLabel].filter(Boolean).join(' - '),
        attendeeName: doc.attendeeName,
        unitPriceClp: doc.item?.unitPrice ?? 0,
        qrPayload: buildQrPayload(rawToken),
    });
    return { filename: `${doc.ticket.publicCode}.pdf`, bytes };
}

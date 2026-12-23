import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketOrderItems,
    ticketOrders,
    ticketPassAdmissions,
    ticketResaleListings,
    tickets,
    ticketSeats,
    ticketTokens,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { TicketInventoryError } from './inventory.js';
import { computeTicketPaidValue, isPaidOrderStatus, resolveEventSettings } from './pricing.js';
import { refundResaleSeller } from './refunds-and-cancellation.js';
import { logTicketAudit, TicketDomainError } from './utils.js';
import type { TicketResaleListingView } from '@simple/types';

type OrderRow = typeof ticketOrders.$inferSelect;

export async function listEventResale(eventId: string): Promise<TicketResaleListingView[]> {
    const rows = await db.select({ listing: ticketResaleListings, typeName: ticketTypes.name, seatLabel: tickets.seatLabel })
        .from(ticketResaleListings)
        .innerJoin(tickets, eq(tickets.id, ticketResaleListings.ticketId))
        .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
        .where(and(eq(ticketResaleListings.eventId, eventId), eq(ticketResaleListings.status, 'active')))
        .orderBy(asc(ticketResaleListings.priceAmount), asc(ticketResaleListings.createdAt))
        .limit(50);
    return rows.map((r) => ({ id: r.listing.id, ticketTypeName: r.typeName, seatLabel: r.seatLabel, price: r.listing.priceAmount }));
}

/** Publica una entrada en la reventa oficial, siempre a lo que costó o menos. */
export async function createResaleListing(input: { order: OrderRow; ticketCode: string; price?: number }): Promise<{ ok: true; id: string; price: number }> {
    const { order } = input;
    if (!isPaidOrderStatus(order.status)) throw new TicketDomainError('La orden no está pagada.', 'ORDER_NOT_PAID', 409);
    const event = await db.query.ticketEvents.findFirst({ where: eq(ticketEvents.id, order.eventId) });
    if (!event || !resolveEventSettings(event.settings).allowResale) {
        throw new TicketDomainError('Este evento no tiene reventa oficial.', 'RESALE_DISABLED', 409);
    }
    if (event.startsAt <= new Date() || ['cancelled', 'completed'].includes(event.status)) {
        throw new TicketDomainError('El evento ya comenzó o fue cancelado.', 'EVENT_CLOSED', 409);
    }
    return db.transaction(async (tx) => {
        const [ticket] = await tx.select().from(tickets)
            .where(and(eq(tickets.orderId, order.id), eq(tickets.publicCode, input.ticketCode.trim().toUpperCase()))).for('update');
        if (!ticket) throw new TicketDomainError('Entrada no encontrada.', 'TICKET_NOT_FOUND', 404);
        if (ticket.status !== 'valid') throw new TicketDomainError('Esta entrada ya no se puede revender.', 'TICKET_NOT_RESELLABLE', 409);
        const [passUsed] = await tx.select({ id: ticketPassAdmissions.ticketId }).from(ticketPassAdmissions).where(eq(ticketPassAdmissions.ticketId, ticket.id)).limit(1);
        if (passUsed) throw new TicketDomainError('Este abono ya se usó en uno de sus eventos.', 'PASS_ALREADY_USED', 409);
        const [item] = await tx.select().from(ticketOrderItems).where(eq(ticketOrderItems.id, ticket.orderItemId));
        const [type] = await tx.select().from(ticketTypes).where(eq(ticketTypes.id, ticket.ticketTypeId));
        const paid = Math.floor(computeTicketPaidValue(order, item!.unitPrice) / Math.max(1, type!.admitsPerUnit));
        if (paid <= 0) throw new TicketDomainError('Las entradas gratuitas no se revenden: puedes transferirla.', 'FREE_TICKET', 409);
        const price = input.price ?? paid;
        if (price > paid || price < 1) {
            throw new TicketDomainError(`El precio máximo es lo que pagaste: $${paid.toLocaleString('es-CL')}.`, 'RESALE_PRICE_CAP', 400);
        }
        const [open] = await tx.select({ id: ticketResaleListings.id }).from(ticketResaleListings)
            .where(and(eq(ticketResaleListings.ticketId, ticket.id), inArray(ticketResaleListings.status, ['active', 'reserved'])));
        if (open) throw new TicketDomainError('Esta entrada ya está publicada.', 'ALREADY_LISTED', 409);
        const [row] = await tx.insert(ticketResaleListings).values({
            accountId: order.accountId, eventId: order.eventId, ticketId: ticket.id, sellerOrderId: order.id, priceAmount: price,
        }).returning();
        return { ok: true as const, id: row!.id, price };
    });
}

export async function cancelResaleListing(order: OrderRow, listingId: string): Promise<{ ok: true }> {
    const rows = await db.update(ticketResaleListings).set({ status: 'cancelled' })
        .where(and(eq(ticketResaleListings.id, listingId), eq(ticketResaleListings.sellerOrderId, order.id), eq(ticketResaleListings.status, 'active')))
        .returning({ id: ticketResaleListings.id });
    if (rows.length === 0) throw new TicketDomainError('La publicación ya se vendió o alguien la está comprando.', 'LISTING_NOT_ACTIVE', 409);
    return { ok: true };
}

/** Aparta la entrada publicada mientras el comprador paga y crea su ítem de orden. */
export async function reserveResaleListingTx(tx: any, input: { eventId: string; orderId: string; listingId: string; expiresAt: Date }): Promise<number> {
    const [listing]: Array<typeof ticketResaleListings.$inferSelect> = await tx.select().from(ticketResaleListings)
        .where(and(eq(ticketResaleListings.id, input.listingId), eq(ticketResaleListings.eventId, input.eventId))).for('update');
    if (!listing || listing.status !== 'active') {
        throw new TicketInventoryError('Esa entrada ya no está disponible en la reventa.', 'RESALE_UNAVAILABLE', 409);
    }
    const [event] = await tx.select().from(ticketEvents)
        .where(and(eq(ticketEvents.id, input.eventId), inArray(ticketEvents.status, ['published', 'sold_out']), gt(ticketEvents.endsAt, new Date())));
    if (!event) throw new TicketInventoryError('Este evento no tiene ventas activas.', 'EVENT_NOT_PUBLISHED', 409);
    const [ticket] = await tx.select({ ticket: tickets, typeName: ticketTypes.name }).from(tickets)
        .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId)).where(eq(tickets.id, listing.ticketId));
    if (ticket?.ticket.status !== 'valid') throw new TicketInventoryError('Esa entrada ya no es válida.', 'RESALE_UNAVAILABLE', 409);
    await tx.update(ticketResaleListings).set({ status: 'reserved', buyerOrderId: input.orderId, reservedUntil: input.expiresAt })
        .where(eq(ticketResaleListings.id, listing.id));
    await tx.insert(ticketOrderItems).values({
        orderId: input.orderId, ticketTypeId: ticket.ticket.ticketTypeId, ticketTypeNameSnapshot: ticket.typeName,
        quantity: 1, unitPrice: listing.priceAmount, subtotalAmount: listing.priceAmount,
    });
    return listing.priceAmount;
}

/** Al confirmarse el pago, la entrada original deja de servir y su lugar pasa al comprador. */
export async function completeResalePurchaseTx(tx: any, order: OrderRow): Promise<string> {
    const [listing]: Array<typeof ticketResaleListings.$inferSelect> = await tx.select().from(ticketResaleListings)
        .where(and(eq(ticketResaleListings.buyerOrderId, order.id), eq(ticketResaleListings.status, 'reserved'))).for('update');
    if (!listing) throw new TicketInventoryError('La entrada de reventa se liberó antes de confirmar el pago.', 'LATE_PAYMENT_NO_STOCK', 409);
    const [ticket] = await tx.update(tickets).set({ status: 'transferred', voidedAt: new Date(), voidReason: 'Vendida en la reventa oficial' })
        .where(and(eq(tickets.id, listing.ticketId), eq(tickets.status, 'valid'))).returning();
    if (!ticket) throw new TicketInventoryError('La entrada de reventa ya no es válida.', 'LATE_PAYMENT_NO_STOCK', 409);
    await tx.update(ticketTokens).set({ status: 'revoked', rotatedAt: new Date() }).where(eq(ticketTokens.ticketId, ticket.id));
    if (ticket.seatId) await tx.update(ticketSeats).set({ orderId: order.id, status: 'sold' }).where(eq(ticketSeats.id, ticket.seatId));
    await tx.update(ticketResaleListings).set({ status: 'sold', soldAt: new Date(), refundStatus: 'pending' }).where(eq(ticketResaleListings.id, listing.id));
    return listing.id;
}

/** Devuelve el dinero a quien vendió. Si la pasarela falla, queda pendiente para el organizador. */
export async function settleResaleSeller(listingId: string): Promise<void> {
    const [listing] = await db.update(ticketResaleListings).set({ refundStatus: 'processing' })
        .where(and(eq(ticketResaleListings.id, listingId), sql`${ticketResaleListings.refundStatus} IN ('pending', 'manual')`)).returning();
    if (!listing) return;
    const refunded = await refundResaleSeller(listing);
    await db.update(ticketResaleListings).set({ refundStatus: refunded ? 'refunded' : 'manual' }).where(eq(ticketResaleListings.id, listing.id));
    await logTicketAudit({
        accountId: listing.accountId, eventId: listing.eventId, entityType: 'resale', entityId: listing.id,
        action: refunded ? 'seller_refunded' : 'seller_refund_manual', metadata: { amount: listing.priceAmount },
    });
}

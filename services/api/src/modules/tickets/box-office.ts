import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketCheckins, ticketEvents, ticketOrderItems, ticketOrders, ticketPayments, tickets } from '../../db/schema/tickets.js';
import { reserveOrderAddonsTx } from './addons.js';
import { reserveSelectedSeatsTx } from './checkout-rules.js';
import { deliverSingleTicketEmail } from './deliveries.js';
import { fulfillPaidOrderTx } from './fulfillment.js';
import { releaseExpiredTicketReservations, reserveTicketInventoryTx, TicketInventoryError } from './inventory.js';
import { computeOrderAccessToken, generateOpaqueToken, generatePublicCode, logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type { TicketBoxOfficeInput, TicketBoxOfficeResponse, TicketCourtesyInput, TicketCourtesyResponse } from '@simple/types';

/** Venta presencial o cortesía: descuenta del mismo cupo que la venta en línea y emite al instante. */
export async function sellAtBoxOffice(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    data: TicketBoxOfficeInput;
}): Promise<TicketBoxOfficeResponse> {
    const { data } = input;
    const isCourtesy = data.paymentMethod === 'courtesy';
    await releaseExpiredTicketReservations(25).catch(() => {});
    const result = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`st-box:${input.eventId}:${data.idempotencyKey}`}))`);
        const [event] = await tx.select().from(ticketEvents).where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId)));
        if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
        if (event.endsAt <= new Date()) throw new TicketDomainError('El evento ya terminó.', 'EVENT_CLOSED', 409);
        const [previous] = await tx.select().from(ticketOrders)
            .where(and(eq(ticketOrders.eventId, event.id), eq(ticketOrders.idempotencyKey, data.idempotencyKey)));
        if (previous) {
            const [count] = await tx.select({ n: sql<number>`COUNT(*)::int` }).from(tickets).where(eq(tickets.orderId, previous.id));
            return { order: previous, total: previous.totalAmount, ticketCount: count?.n ?? 0, deliveryIds: [] as string[] };
        }

        const parts = data.buyerName.trim().split(/\s+/);
        const expiresAt = new Date(Date.now() + 5 * 60_000);
        const [order] = await tx.insert(ticketOrders).values({
            publicId: generatePublicCode('ORD'),
            accessTokenHash: generateOpaqueToken(24),
            accountId: input.accountId,
            eventId: event.id,
            buyerFirstName: parts[0] || 'Público',
            buyerLastName: parts.slice(1).join(' ') || '-',
            buyerEmail: data.buyerEmail?.trim().toLowerCase() ?? '',
            buyerPhone: data.buyerPhone?.trim() || null,
            buyerExtraData: { ...(data.note?.trim() ? { note: data.note.trim() } : {}), ...(data.seatIds?.length ? { seatIds: data.seatIds } : {}) },
            subtotalAmount: 0,
            totalAmount: 0,
            paymentMethod: data.paymentMethod,
            channel: isCourtesy ? 'courtesy' : 'box_office',
            idempotencyKey: data.idempotencyKey,
            expiresAt,
        }).returning();
        const lines = await reserveTicketInventoryTx(tx, { eventId: event.id, orderId: order!.id, items: data.items, expiresAt, staff: true });
        await reserveSelectedSeatsTx(tx, { eventId: event.id, orderId: order!.id, seatIds: [...new Set(data.seatIds ?? [])], reservedItems: lines, expiresAt });
        for (const line of lines) {
            const unitPrice = isCourtesy ? 0 : line.unitPrice;
            await tx.insert(ticketOrderItems).values({
                orderId: order!.id, ticketTypeId: line.ticketType.id, ticketTypeNameSnapshot: line.ticketType.name,
                quantity: line.quantity, unitPrice, subtotalAmount: unitPrice * line.quantity,
            });
        }
        const addonsAmount = await reserveOrderAddonsTx(tx, {
            eventId: event.id, orderId: order!.id, items: data.addons ?? [], ticketTypeIds: lines.map((l) => l.ticketType.id), ignoreLimits: true,
        });
        const subtotal = (isCourtesy ? 0 : lines.reduce((sum, l) => sum + l.subtotal, 0)) + addonsAmount;
        const discountAmount = isCourtesy ? addonsAmount : 0;
        const total = subtotal - discountAmount;
        await tx.update(ticketOrders).set({ subtotalAmount: subtotal, addonsAmount, discountAmount, totalAmount: total }).where(eq(ticketOrders.id, order!.id));
        await tx.insert(ticketPayments).values({
            accountId: input.accountId, orderId: order!.id, provider: total > 0 ? data.paymentMethod : 'free', amount: total,
            providerFeeAmount: 0, netReceivedAmount: total, status: 'approved', confirmedVia: 'box_office', confirmedAt: new Date(),
        });
        const done = await fulfillPaidOrderTx(tx, order!.id, { sendEmail: Boolean(data.buyerEmail?.trim()) });
        if (!done.ok) throw new TicketDomainError(done.reason, 'BOX_OFFICE_FAILED', 409);
        if (data.admitNow) {
            const now = new Date();
            await tx.update(tickets).set({ status: 'used', checkedInAt: now, isInside: true, lastMovementAt: now }).where(eq(tickets.orderId, order!.id));
            await tx.insert(ticketCheckins).values(done.issued.map((t) => ({
                accountId: input.accountId, eventId: event.id, ticketId: t.id, operatorUserId: input.actorUserId, deviceId: 'taquilla',
                idempotencyKey: `box:${t.publicCode}`, result: 'admitted', source: 'manual', scannedAt: now,
            })));
        }
        return { order: order!, total, ticketCount: done.issued.length, deliveryIds: done.deliveryIds };
    });
    for (const id of result.deliveryIds) void deliverSingleTicketEmail(id);
    await logTicketAudit({
        accountId: input.accountId, eventId: input.eventId, actorUserId: input.actorUserId, entityType: 'order', entityId: result.order.id,
        action: isCourtesy ? 'courtesy' : 'box_office_sale', metadata: { publicId: result.order.publicId, total: result.total, tickets: result.ticketCount, method: data.paymentMethod },
    });
    const token = computeOrderAccessToken(result.order.id, result.order.accessTokenHash);
    return {
        ok: true,
        publicId: result.order.publicId,
        orderUrl: `${resolveTicketsAppOrigin()}/orden/${result.order.publicId}?token=${encodeURIComponent(token)}`,
        total: result.total,
        ticketCount: result.ticketCount,
    };
}

export async function sendCourtesies(input: { accountId: string; actorUserId: string; eventId: string; data: TicketCourtesyInput; batchKey: string }): Promise<TicketCourtesyResponse> {
    const failed: TicketCourtesyResponse['failed'] = [];
    let created = 0;
    for (const guest of input.data.guests) {
        try {
            await sellAtBoxOffice({
                accountId: input.accountId, actorUserId: input.actorUserId, eventId: input.eventId,
                data: {
                    buyerName: guest.name, buyerEmail: guest.email, paymentMethod: 'courtesy', note: input.data.note,
                    items: [{ ticketTypeId: input.data.ticketTypeId, quantity: 1 }],
                    idempotencyKey: `cortesia:${input.batchKey}:${guest.email.toLowerCase()}`.slice(0, 120),
                },
            });
            created += 1;
        } catch (error) {
            if (!(error instanceof TicketDomainError) && !(error instanceof TicketInventoryError)) throw error;
            failed.push({ email: guest.email, error: error.message });
        }
    }
    return { ok: true, created, failed };
}

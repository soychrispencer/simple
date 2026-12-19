import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    ticketEvents,
    ticketInventoryReservations,
    ticketOrders,
    ticketTypes,
} from '../../db/schema/tickets.js';
import { releaseExpiredSeatReservationsTx, releaseOrderSeatsTx } from './seatmaps-and-waitlist.js';

export class TicketInventoryError extends Error {
    statusCode: number;
    code: string;

    constructor(message: string, code = 'INVENTORY_UNAVAILABLE', statusCode = 409) {
        super(message);
        this.name = 'TicketInventoryError';
        this.code = code;
        this.statusCode = statusCode;
    }
}

export type RequestedCheckoutItem = {
    ticketTypeId: string;
    quantity: number;
};

/**
 * Reserva cupos de forma atómica con locks determinísticos (`ORDER BY id ASC FOR UPDATE`)
 * para evitar deadlocks y prevenir cualquier sobreventa concurrente.
 */
export async function reserveTicketInventoryTx(
    tx: any,
    input: {
        eventId: string;
        orderId: string;
        items: RequestedCheckoutItem[];
        expiresAt: Date;
    },
): Promise<Array<{
    ticketType: typeof ticketTypes.$inferSelect;
    quantity: number;
    unitPrice: number;
    subtotal: number;
}>> {
    // Consolidar ítems repetidos y ordenar determinísticamente por ID
    const consolidated = new Map<string, number>();
    for (const item of input.items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
            throw new TicketInventoryError('La cantidad de entradas debe ser mayor a cero.', 'INVALID_QUANTITY', 400);
        }
        consolidated.set(item.ticketTypeId, (consolidated.get(item.ticketTypeId) ?? 0) + item.quantity);
    }
    if (consolidated.size === 0) {
        throw new TicketInventoryError('Debes seleccionar al menos una entrada.', 'EMPTY_ITEMS', 400);
    }

    const sortedIds = [...consolidated.keys()].sort((a, b) => a.localeCompare(b));
    const now = new Date();

    const [eventRow] = await tx.select()
        .from(ticketEvents)
        .where(eq(ticketEvents.id, input.eventId))
        .limit(1)
        .for('update');

    if (!eventRow) {
        throw new TicketInventoryError('El evento no existe.', 'EVENT_NOT_FOUND', 404);
    }
    if (eventRow.status !== 'published') {
        throw new TicketInventoryError('Este evento no tiene ventas activas en este momento.', 'EVENT_NOT_PUBLISHED', 409);
    }
    if (eventRow.salesStartAt && eventRow.salesStartAt > now) {
        throw new TicketInventoryError('La venta de entradas para este evento aún no comienza.', 'SALES_NOT_STARTED', 409);
    }
    if (eventRow.salesEndAt && eventRow.salesEndAt <= now) {
        throw new TicketInventoryError('El período de venta de entradas ya finalizó.', 'SALES_ENDED', 409);
    }

    const lockedTypes: Array<typeof ticketTypes.$inferSelect> = await tx.select()
        .from(ticketTypes)
        .where(and(
            eq(ticketTypes.eventId, input.eventId),
            inArray(ticketTypes.id, sortedIds),
        ))
        .orderBy(asc(ticketTypes.id))
        .for('update');

    if (lockedTypes.length !== sortedIds.length) {
        throw new TicketInventoryError('Alguno de los tipos de entrada seleccionados no pertenece al evento.', 'TICKET_TYPE_NOT_FOUND', 404);
    }

    const totalRequestedQty = [...consolidated.values()].reduce((acc, qty) => acc + qty, 0);
    if (totalRequestedQty > eventRow.maxTicketsPerOrder) {
        throw new TicketInventoryError(
            `Puedes adquirir como máximo ${eventRow.maxTicketsPerOrder} entradas por compra.`,
            'MAX_PER_ORDER_EXCEEDED',
            400,
        );
    }

    // Validar aforo global si el evento lo define
    if (eventRow.totalCapacity != null) {
        const allEventTypes: Array<{ soldCount: number; reservedCount: number }> = await tx.select({
            soldCount: ticketTypes.soldCount,
            reservedCount: ticketTypes.reservedCount,
        })
            .from(ticketTypes)
            .where(eq(ticketTypes.eventId, input.eventId));

        const currentUsed = allEventTypes.reduce((sum, row) => sum + row.soldCount + row.reservedCount, 0);
        if (currentUsed + totalRequestedQty > eventRow.totalCapacity) {
            const remaining = Math.max(0, eventRow.totalCapacity - currentUsed);
            throw new TicketInventoryError(
                remaining === 0
                    ? 'El evento alcanzó su capacidad máxima.'
                    : `Solo quedan ${remaining} cupos disponibles para este evento.`,
                'EVENT_CAPACITY_EXCEEDED',
                409,
            );
        }
    }

    const resolvedItems: Array<{
        ticketType: typeof ticketTypes.$inferSelect;
        quantity: number;
        unitPrice: number;
        subtotal: number;
    }> = [];

    for (const typeRow of lockedTypes) {
        const qty = consolidated.get(typeRow.id)!;
        if (!typeRow.isActive) {
            throw new TicketInventoryError(`La entrada "${typeRow.name}" no está disponible.`, 'TICKET_TYPE_INACTIVE', 409);
        }
        if (typeRow.salesStartAt && typeRow.salesStartAt > now) {
            throw new TicketInventoryError(`La entrada "${typeRow.name}" aún no inicia su venta.`, 'TICKET_TYPE_NOT_STARTED', 409);
        }
        if (typeRow.salesEndAt && typeRow.salesEndAt <= now) {
            throw new TicketInventoryError(`La entrada "${typeRow.name}" cerró su venta.`, 'TICKET_TYPE_ENDED', 409);
        }
        if (qty < typeRow.minPerOrder) {
            throw new TicketInventoryError(
                `El mínimo para "${typeRow.name}" es ${typeRow.minPerOrder}.`,
                'MIN_PER_ORDER',
                400,
            );
        }
        if (qty > typeRow.maxPerOrder) {
            throw new TicketInventoryError(
                `El máximo por compra para "${typeRow.name}" es ${typeRow.maxPerOrder}.`,
                'MAX_PER_ORDER',
                400,
            );
        }

        const available = typeRow.quota - typeRow.soldCount - typeRow.reservedCount;
        if (qty > available) {
            throw new TicketInventoryError(
                available <= 0
                    ? `No quedan entradas disponibles para "${typeRow.name}".`
                    : `Solo quedan ${available} entradas disponibles para "${typeRow.name}".`,
                'INSUFFICIENT_STOCK',
                409,
            );
        }

        await tx.update(ticketTypes)
            .set({
                reservedCount: sql`${ticketTypes.reservedCount} + ${qty}`,
                updatedAt: now,
            })
            .where(eq(ticketTypes.id, typeRow.id));

        await tx.insert(ticketInventoryReservations).values({
            orderId: input.orderId,
            ticketTypeId: typeRow.id,
            quantity: qty,
            status: 'active',
            expiresAt: input.expiresAt,
        });

        const unitPrice = typeRow.kind === 'free' || typeRow.kind === 'courtesy' ? 0 : typeRow.priceAmount;
        resolvedItems.push({
            ticketType: typeRow,
            quantity: qty,
            unitPrice,
            subtotal: unitPrice * qty,
        });
    }

    return resolvedItems;
}

/**
 * Convierte reservas activas de una orden en ventas confirmadas (`reserved -> sold`).
 * Idempotente: si ya fueron confirmadas, no vuelve a descontar inventario.
 */
export async function confirmOrderReservationsTx(tx: any, orderId: string, eventId: string): Promise<void> {
    const activeReservations: Array<typeof ticketInventoryReservations.$inferSelect> = await tx.select()
        .from(ticketInventoryReservations)
        .where(and(
            eq(ticketInventoryReservations.orderId, orderId),
            eq(ticketInventoryReservations.status, 'active'),
        ))
        .orderBy(asc(ticketInventoryReservations.ticketTypeId))
        .for('update');

    if (activeReservations.length === 0) return;

    const now = new Date();
    const typeIds = [...new Set(activeReservations.map((r) => r.ticketTypeId))].sort((a, b) => a.localeCompare(b));
    await tx.select({ id: ticketTypes.id })
        .from(ticketTypes)
        .where(inArray(ticketTypes.id, typeIds))
        .orderBy(asc(ticketTypes.id))
        .for('update');

    for (const res of activeReservations) {
        await tx.update(ticketTypes)
            .set({
                reservedCount: sql`GREATEST(0, ${ticketTypes.reservedCount} - ${res.quantity})`,
                soldCount: sql`${ticketTypes.soldCount} + ${res.quantity}`,
                updatedAt: now,
            })
            .where(eq(ticketTypes.id, res.ticketTypeId));

        await tx.update(ticketInventoryReservations)
            .set({ status: 'confirmed', releasedAt: now })
            .where(eq(ticketInventoryReservations.id, res.id));
    }

    // Marcar evento como sold_out si ya no quedan entradas activas disponibles
    const allTypes: Array<{ quota: number; soldCount: number; reservedCount: number; isActive: boolean }> = await tx.select({
        quota: ticketTypes.quota,
        soldCount: ticketTypes.soldCount,
        reservedCount: ticketTypes.reservedCount,
        isActive: ticketTypes.isActive,
    }).from(ticketTypes).where(eq(ticketTypes.eventId, eventId));

    const hasRemaining = allTypes.some((t) => t.isActive && (t.quota - t.soldCount - t.reservedCount) > 0);
    if (!hasRemaining && allTypes.length > 0) {
        await tx.update(ticketEvents)
            .set({ status: 'sold_out', updatedAt: now })
            .where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.status, 'published')));
    }
}

/**
 * Libera reservas de una orden (por expiración o cancelación) restaurando `reserved_count`.
 */
export async function releaseOrderReservationsTx(
    tx: any,
    orderId: string,
    targetStatus: 'released' | 'expired' = 'released',
): Promise<number> {
    const activeReservations: Array<typeof ticketInventoryReservations.$inferSelect> = await tx.select()
        .from(ticketInventoryReservations)
        .where(and(
            eq(ticketInventoryReservations.orderId, orderId),
            eq(ticketInventoryReservations.status, 'active'),
        ))
        .orderBy(asc(ticketInventoryReservations.ticketTypeId))
        .for('update');

    if (activeReservations.length === 0) return 0;

    const now = new Date();
    const typeIds = [...new Set(activeReservations.map((r) => r.ticketTypeId))].sort((a, b) => a.localeCompare(b));
    await tx.select({ id: ticketTypes.id })
        .from(ticketTypes)
        .where(inArray(ticketTypes.id, typeIds))
        .orderBy(asc(ticketTypes.id))
        .for('update');

    let releasedQty = 0;
    for (const res of activeReservations) {
        releasedQty += res.quantity;
        await tx.update(ticketTypes)
            .set({
                reservedCount: sql`GREATEST(0, ${ticketTypes.reservedCount} - ${res.quantity})`,
                updatedAt: now,
            })
            .where(eq(ticketTypes.id, res.ticketTypeId));

        await tx.update(ticketInventoryReservations)
            .set({ status: targetStatus, releasedAt: now })
            .where(eq(ticketInventoryReservations.id, res.id));
    }

    await releaseOrderSeatsTx(tx, orderId);
    return releasedQty;
}

/**
 * Job periódico (y ejecutable bajo demanda en tests) que libera reservas vencidas
 * y marca órdenes pendientes expiradas.
 */
export async function releaseExpiredTicketReservations(limit = 100): Promise<{ releasedOrders: number; releasedTickets: number }> {
    const now = new Date();
    const expiredOrderRows = await db.selectDistinct({ orderId: ticketInventoryReservations.orderId })
        .from(ticketInventoryReservations)
        .where(and(
            eq(ticketInventoryReservations.status, 'active'),
            lte(ticketInventoryReservations.expiresAt, now),
        ))
        .limit(limit);

    let releasedOrders = 0;
    let releasedTickets = 0;

    for (const row of expiredOrderRows) {
        await db.transaction(async (tx) => {
            const [order] = await tx.select()
                .from(ticketOrders)
                .where(eq(ticketOrders.id, row.orderId))
                .limit(1)
                .for('update');

            if (!order) return;
            // Si la orden ya fue pagada, nunca liberar como expirada (confirmar si quedara algo activo)
            if (order.status === 'paid') return;

            const qty = await releaseOrderReservationsTx(tx, order.id, 'expired');
            if (qty > 0) {
                releasedTickets += qty;
                releasedOrders += 1;
                if (order.status === 'pending' || order.status === 'awaiting_payment') {
                    await tx.update(ticketOrders)
                        .set({ status: 'expired', updatedAt: now })
                        .where(eq(ticketOrders.id, order.id));
                }
            }
        });
    }

    await db.transaction(async (tx) => {
        await releaseExpiredSeatReservationsTx(tx, now);
    });

    return { releasedOrders, releasedTickets };
}

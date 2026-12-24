import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketAddons, ticketEvents, ticketOrderAddons } from '../../db/schema/tickets.js';
import { logTicketAudit, TicketDomainError } from './utils.js';
import type { TicketAddonInput, TicketAddonView } from '@simple/types';

export function mapAddonToView(row: typeof ticketAddons.$inferSelect): TicketAddonView {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        price: row.priceAmount,
        stock: row.stock,
        available: row.stock == null ? null : Math.max(0, row.stock - row.soldCount - row.reservedCount),
        sold: row.soldCount,
        maxPerOrder: row.maxPerOrder,
        ticketTypeIds: row.ticketTypeIds ?? [],
        sortOrder: row.sortOrder,
        isActive: row.isActive,
    };
}

export async function listEventAddons(eventId: string, onlyActive = false): Promise<TicketAddonView[]> {
    const rows = await db.select().from(ticketAddons)
        .where(onlyActive ? and(eq(ticketAddons.eventId, eventId), eq(ticketAddons.isActive, true)) : eq(ticketAddons.eventId, eventId))
        .orderBy(asc(ticketAddons.sortOrder), asc(ticketAddons.createdAt));
    return rows.map(mapAddonToView);
}

export async function saveEventAddon(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    addonId?: string;
    data: TicketAddonInput;
}): Promise<TicketAddonView> {
    const [event] = await db.select({ id: ticketEvents.id }).from(ticketEvents)
        .where(and(eq(ticketEvents.id, input.eventId), eq(ticketEvents.accountId, input.accountId))).limit(1);
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const values = {
        name: input.data.name.trim(),
        description: input.data.description?.trim() ?? '',
        priceAmount: input.data.price,
        stock: input.data.stock ?? null,
        maxPerOrder: input.data.maxPerOrder ?? 10,
        ticketTypeIds: input.data.ticketTypeIds ?? [],
        sortOrder: input.data.sortOrder ?? 0,
        isActive: input.data.isActive ?? true,
        updatedAt: new Date(),
    };
    const row = await db.transaction(async (tx) => {
        if (!input.addonId) {
            const [created] = await tx.insert(ticketAddons)
                .values({ accountId: input.accountId, eventId: event.id, ...values }).returning();
            return created!;
        }
        const [current] = await tx.select().from(ticketAddons)
            .where(and(eq(ticketAddons.id, input.addonId), eq(ticketAddons.eventId, event.id))).for('update');
        if (!current) throw new TicketDomainError('Adicional no encontrado.', 'ADDON_NOT_FOUND', 404);
        const committed = current.soldCount + current.reservedCount;
        if (values.stock != null && values.stock < committed) {
            throw new TicketDomainError(`Ya hay ${committed} unidades vendidas o reservadas de "${current.name}".`, 'STOCK_BELOW_COMMITTED', 409);
        }
        const [updated] = await tx.update(ticketAddons).set(values).where(eq(ticketAddons.id, current.id)).returning();
        return updated!;
    });
    await logTicketAudit({
        accountId: input.accountId, eventId: input.eventId, actorUserId: input.actorUserId,
        entityType: 'addon', entityId: row.id, action: input.addonId ? 'update' : 'create', metadata: { name: row.name },
    });
    return mapAddonToView(row);
}

/** Elimina el adicional; si ya tuvo ventas, solo deja de ofrecerse para conservar el historial. */
export async function removeEventAddon(accountId: string, eventId: string, addonId: string): Promise<{ ok: true; archived: boolean }> {
    return db.transaction(async (tx) => {
        const [row] = await tx.select().from(ticketAddons)
            .where(and(eq(ticketAddons.id, addonId), eq(ticketAddons.eventId, eventId), eq(ticketAddons.accountId, accountId))).for('update');
        if (!row) throw new TicketDomainError('Adicional no encontrado.', 'ADDON_NOT_FOUND', 404);
        const [used] = await tx.select({ id: ticketOrderAddons.id }).from(ticketOrderAddons)
            .where(eq(ticketOrderAddons.addonId, row.id)).limit(1);
        if (used) {
            await tx.update(ticketAddons).set({ isActive: false, updatedAt: new Date() }).where(eq(ticketAddons.id, row.id));
            return { ok: true as const, archived: true };
        }
        await tx.delete(ticketAddons).where(eq(ticketAddons.id, row.id));
        return { ok: true as const, archived: false };
    });
}

export async function reserveOrderAddonsTx(tx: any, input: {
    eventId: string;
    orderId: string;
    items: Array<{ addonId: string; quantity: number }>;
    ticketTypeIds: string[];
    ignoreLimits?: boolean;
}): Promise<number> {
    const wanted = new Map<string, number>();
    for (const item of input.items) wanted.set(item.addonId, (wanted.get(item.addonId) ?? 0) + item.quantity);
    if (wanted.size === 0) return 0;
    const rows: Array<typeof ticketAddons.$inferSelect> = await tx.select().from(ticketAddons)
        .where(and(eq(ticketAddons.eventId, input.eventId), inArray(ticketAddons.id, [...wanted.keys()])))
        .orderBy(asc(ticketAddons.id)).for('update');
    if (rows.length !== wanted.size) throw new TicketDomainError('Uno de los adicionales no pertenece a este evento.', 'ADDON_NOT_FOUND', 404);
    let total = 0;
    for (const row of rows) {
        const quantity = wanted.get(row.id)!;
        if (!row.isActive) throw new TicketDomainError(`"${row.name}" ya no está disponible.`, 'ADDON_INACTIVE', 409);
        if (!input.ignoreLimits && quantity > row.maxPerOrder) {
            throw new TicketDomainError(`Puedes llevar hasta ${row.maxPerOrder} de "${row.name}" por compra.`, 'ADDON_MAX_PER_ORDER', 400);
        }
        const linked = row.ticketTypeIds ?? [];
        if (linked.length > 0 && !linked.some((id) => input.ticketTypeIds.includes(id))) {
            throw new TicketDomainError(`"${row.name}" solo se vende junto a determinadas entradas.`, 'ADDON_REQUIRES_TICKET', 400);
        }
        if (row.stock != null && row.soldCount + row.reservedCount + quantity > row.stock) {
            throw new TicketDomainError(`No quedan suficientes unidades de "${row.name}".`, 'ADDON_OUT_OF_STOCK', 409);
        }
        await tx.update(ticketAddons).set({ reservedCount: sql`${ticketAddons.reservedCount} + ${quantity}` }).where(eq(ticketAddons.id, row.id));
        await tx.insert(ticketOrderAddons).values({
            orderId: input.orderId, addonId: row.id, nameSnapshot: row.name, quantity,
            unitPrice: row.priceAmount, subtotalAmount: row.priceAmount * quantity, status: 'reserved',
        });
        total += row.priceAmount * quantity;
    }
    return total;
}

async function lockOrderAddons(tx: any, orderId: string, status: string): Promise<Array<typeof ticketOrderAddons.$inferSelect>> {
    return tx.select().from(ticketOrderAddons)
        .where(and(eq(ticketOrderAddons.orderId, orderId), eq(ticketOrderAddons.status, status)))
        .orderBy(asc(ticketOrderAddons.addonId)).for('update');
}

export async function confirmOrderAddonsTx(tx: any, orderId: string): Promise<void> {
    for (const row of await lockOrderAddons(tx, orderId, 'reserved')) {
        await tx.update(ticketAddons).set({
            reservedCount: sql`${ticketAddons.reservedCount} - ${row.quantity}`,
            soldCount: sql`${ticketAddons.soldCount} + ${row.quantity}`,
        }).where(eq(ticketAddons.id, row.addonId));
        await tx.update(ticketOrderAddons).set({ status: 'confirmed' }).where(eq(ticketOrderAddons.id, row.id));
    }
    // Pago tardío: las unidades ya se habían liberado y hay que volver a tomarlas.
    for (const row of await lockOrderAddons(tx, orderId, 'released')) {
        const taken = await tx.update(ticketAddons).set({ soldCount: sql`${ticketAddons.soldCount} + ${row.quantity}` })
            .where(and(
                eq(ticketAddons.id, row.addonId),
                sql`(${ticketAddons.stock} IS NULL OR ${ticketAddons.soldCount} + ${ticketAddons.reservedCount} + ${row.quantity} <= ${ticketAddons.stock})`,
            )).returning({ id: ticketAddons.id });
        if (taken.length === 0) throw new TicketDomainError(`"${row.nameSnapshot}" se agotó antes de confirmar el pago.`, 'ADDON_OUT_OF_STOCK', 409);
        await tx.update(ticketOrderAddons).set({ status: 'confirmed' }).where(eq(ticketOrderAddons.id, row.id));
    }
}

export async function releaseOrderAddonsTx(tx: any, orderId: string): Promise<void> {
    for (const row of await lockOrderAddons(tx, orderId, 'reserved')) {
        await tx.update(ticketAddons).set({ reservedCount: sql`${ticketAddons.reservedCount} - ${row.quantity}` }).where(eq(ticketAddons.id, row.addonId));
        await tx.update(ticketOrderAddons).set({ status: 'released' }).where(eq(ticketOrderAddons.id, row.id));
    }
}

export async function refundOrderAddonsTx(tx: any, orderId: string): Promise<void> {
    for (const row of await lockOrderAddons(tx, orderId, 'confirmed')) {
        const back = row.quantity - row.redeemedQuantity;
        if (back > 0) {
            await tx.update(ticketAddons).set({ soldCount: sql`GREATEST(0, ${ticketAddons.soldCount} - ${back})` }).where(eq(ticketAddons.id, row.addonId));
        }
        await tx.update(ticketOrderAddons).set({ status: 'refunded' }).where(eq(ticketOrderAddons.id, row.id));
    }
}

export async function redeemOrderAddon(input: {
    accountId: string;
    actorUserId: string;
    eventId: string;
    orderAddonId: string;
    quantity: number;
}): Promise<{ ok: true; id: string; name: string; quantity: number; redeemed: number }> {
    const [row] = await db.update(ticketOrderAddons)
        .set({ redeemedQuantity: sql`${ticketOrderAddons.redeemedQuantity} + ${input.quantity}` })
        .where(and(
            eq(ticketOrderAddons.id, input.orderAddonId),
            eq(ticketOrderAddons.status, 'confirmed'),
            sql`${ticketOrderAddons.redeemedQuantity} + ${input.quantity} <= ${ticketOrderAddons.quantity}`,
            sql`EXISTS (SELECT 1 FROM ticket_addons a WHERE a.id = ${ticketOrderAddons.addonId} AND a.event_id = ${input.eventId} AND a.account_id = ${input.accountId})`,
        )).returning();
    if (!row) throw new TicketDomainError('Este adicional ya fue entregado o no es válido.', 'ADDON_NOT_REDEEMABLE', 409);
    await logTicketAudit({
        accountId: input.accountId, eventId: input.eventId, actorUserId: input.actorUserId,
        entityType: 'order_addon', entityId: row.id, action: 'redeem', metadata: { quantity: input.quantity, name: row.nameSnapshot },
    });
    return { ok: true, id: row.id, name: row.nameSnapshot, quantity: row.quantity, redeemed: row.redeemedQuantity };
}

import { and, asc, eq, gt, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { restoOrderItems, restoOrders, restoPaymentItems, restoPaymentOrders, restoPayments, restoShifts } from '../../../db/schema/resto.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { paymentLinkCancelledV1, paymentRefundedV1 } from './events.js';

/**
 * Piezas compartidas por cobros y pedidos. Orden de bloqueo en toda la app, para
 * no trabarse entre sí: pedidos (por id) → cobros → turno.
 */
export type PaymentRow = typeof restoPayments.$inferSelect;

export async function orderIdsOf(dbOrTx: any, paymentId: string): Promise<string[]> {
    const rows: Array<{ orderId: string }> = await dbOrTx.select({ orderId: restoPaymentOrders.orderId }).from(restoPaymentOrders)
        .where(eq(restoPaymentOrders.paymentId, paymentId))
        .orderBy(asc(restoPaymentOrders.orderId));
    return rows.map((row) => row.orderId);
}

/** Unidades de cada producto ya pagadas al dividir la cuenta por productos. */
export async function paidQuantities(dbOrTx: any, orderIds: string[]): Promise<Map<string, number>> {
    if (orderIds.length === 0) return new Map();
    const rows: Array<{ itemId: string; quantity: number }> = await dbOrTx.select({
        itemId: restoPaymentItems.orderItemId,
        quantity: sql<number>`sum(${restoPaymentItems.quantity})::int`,
    }).from(restoPaymentItems)
        .innerJoin(restoPayments, eq(restoPayments.id, restoPaymentItems.paymentId))
        .innerJoin(restoOrderItems, eq(restoOrderItems.id, restoPaymentItems.orderItemId))
        .where(and(inArray(restoOrderItems.orderId, orderIds), eq(restoPayments.status, 'captured')))
        .groupBy(restoPaymentItems.orderItemId);
    return new Map(rows.map((row) => [row.itemId, row.quantity]));
}

/** Enlaces de Mercado Pago sin pagar que incluyen alguno de estos pedidos. */
export async function pendingLinksFor(dbOrTx: any, orderIds: string[], options: { forUpdate?: boolean } = {}): Promise<PaymentRow[]> {
    if (orderIds.length === 0) return [];
    const matches: Array<{ paymentId: string }> = await dbOrTx.selectDistinct({ paymentId: restoPaymentOrders.paymentId })
        .from(restoPaymentOrders)
        .innerJoin(restoPayments, eq(restoPayments.id, restoPaymentOrders.paymentId))
        .where(and(inArray(restoPaymentOrders.orderId, orderIds), eq(restoPayments.status, 'pending')));
    if (matches.length === 0) return [];
    const query = dbOrTx.select().from(restoPayments)
        .where(and(inArray(restoPayments.id, matches.map((row) => row.paymentId)), eq(restoPayments.status, 'pending')))
        .orderBy(asc(restoPayments.id));
    return options.forUpdate ? query.for('update') : query;
}

/**
 * Lo que otras personas de la mesa están pagando ahora desde su teléfono. Se
 * descuenta de lo que se le ofrece a cada uno, para que dos no paguen lo mismo.
 */
export async function guestReservations(dbOrTx: any, orderIds: string[], exceptGuestKey: string | null, now: Date): Promise<{ amounts: Map<string, number>; items: Map<string, number> }> {
    const amounts = new Map<string, number>();
    const items = new Map<string, number>();
    if (orderIds.length === 0) return { amounts, items };
    const active = and(
        eq(restoPayments.status, 'pending'),
        gt(restoPayments.expiresAt, now),
        exceptGuestKey ? ne(restoPayments.guestKey, exceptGuestKey) : isNotNull(restoPayments.guestKey),
    );
    const byOrder: Array<{ id: string; total: number }> = await dbOrTx.select({ id: restoPaymentOrders.orderId, total: sql<number>`sum(${restoPaymentOrders.amountMinor})::int` })
        .from(restoPaymentOrders).innerJoin(restoPayments, eq(restoPayments.id, restoPaymentOrders.paymentId))
        .where(and(inArray(restoPaymentOrders.orderId, orderIds), active)).groupBy(restoPaymentOrders.orderId);
    for (const row of byOrder) amounts.set(row.id, row.total);
    const byItem: Array<{ id: string; total: number }> = await dbOrTx.select({ id: restoPaymentItems.orderItemId, total: sql<number>`sum(${restoPaymentItems.quantity})::int` })
        .from(restoPaymentItems).innerJoin(restoPayments, eq(restoPayments.id, restoPaymentItems.paymentId))
        .innerJoin(restoOrderItems, eq(restoOrderItems.id, restoPaymentItems.orderItemId))
        .where(and(inArray(restoOrderItems.orderId, orderIds), active)).groupBy(restoPaymentItems.orderItemId);
    for (const row of byItem) items.set(row.id, row.total);
    return { amounts, items };
}

/** Tras un pago, anula solo los enlaces que ya cobrarían de más: el resto de la mesa puede seguir pagando su parte. */
export async function cancelExcessLinks(tx: any, context: CommandContext, orderIds: string[]): Promise<DomainEventEnvelope[]> {
    const links = await pendingLinksFor(tx, orderIds, { forUpdate: true });
    const orders: Array<{ id: string; due: number }> = await tx.select({ id: restoOrders.id, due: sql<number>`greatest(${restoOrders.totalMinor} - ${restoOrders.paidMinor}, 0)::int` })
        .from(restoOrders).where(inArray(restoOrders.id, orderIds));
    const left = new Map(orders.map((order) => [order.id, order.due]));
    const excess: PaymentRow[] = [];
    for (const link of links) {
        const lines: Array<{ orderId: string; amountMinor: number }> = await tx.select().from(restoPaymentOrders).where(eq(restoPaymentOrders.paymentId, link.id));
        const known = lines.filter((line) => left.has(line.orderId));
        if (known.some((line) => line.amountMinor > left.get(line.orderId)!)) excess.push(link);
        else for (const line of known) left.set(line.orderId, left.get(line.orderId)! - line.amountMinor);
    }
    return cancelLinks(tx, context, excess);
}

/** Anula los enlaces pendientes de estos pedidos (ya bloqueados por quien llama). */
export async function cancelPendingLinks(tx: any, context: CommandContext, orderIds: string[], options: { guestKey?: string } = {}): Promise<DomainEventEnvelope[]> {
    const links = await pendingLinksFor(tx, orderIds, { forUpdate: true });
    return cancelLinks(tx, context, options.guestKey ? links.filter((link) => link.guestKey === options.guestKey || link.guestKey === null) : links);
}

export async function cancelLinks(tx: any, context: CommandContext, links: PaymentRow[]): Promise<DomainEventEnvelope[]> {
    const events: DomainEventEnvelope[] = [];
    for (const link of links) {
        await tx.update(restoPayments).set({ status: 'cancelled', updatedAt: context.now ?? new Date() }).where(eq(restoPayments.id, link.id));
        events.push(buildEvent(paymentLinkCancelledV1, { ...context, locationId: link.locationId }, {
            aggregateId: link.id,
            payload: { orderIds: await orderIdsOf(tx, link.id) },
        }));
    }
    return events;
}

/**
 * `paid_minor` y `paid_at` se derivan siempre de los cobros vigentes: un pedido
 * está pagado cuando lo cobrado alcanza su total. Es el único lugar que los escribe.
 */
export async function refreshPaid(tx: any, orderIds: string[], now: Date): Promise<void> {
    if (orderIds.length === 0) return;
    const covered: Array<{ orderId: string; total: number }> = await tx.select({
        orderId: restoPaymentOrders.orderId,
        total: sql<number>`sum(${restoPaymentOrders.amountMinor})::int`,
    })
        .from(restoPaymentOrders)
        .innerJoin(restoPayments, eq(restoPayments.id, restoPaymentOrders.paymentId))
        .where(and(inArray(restoPaymentOrders.orderId, orderIds), eq(restoPayments.status, 'captured')))
        .groupBy(restoPaymentOrders.orderId);
    const paid = new Map(covered.map((row) => [row.orderId, row.total]));
    for (const id of orderIds) {
        const paidMinor = paid.get(id) ?? 0;
        await tx.update(restoOrders).set({
            paidMinor,
            paidAt: paid.has(id)
                ? sql`case when ${restoOrders.totalMinor} <= ${paidMinor}::int then coalesce(${restoOrders.paidAt}, ${now.toISOString()}::timestamptz) end`
                : null,
            updatedAt: now,
        }).where(eq(restoOrders.id, id));
    }
}

/** Deja sin efecto lo que una app de delivery cobró por un pedido (ya bloqueado) que no se hizo. */
export async function releasePlatformPayments(tx: any, context: CommandContext, orderId: string, reason: string | null, now: Date): Promise<DomainEventEnvelope[]> {
    const rows: PaymentRow[] = await tx.select().from(restoPayments).where(and(
        inArray(restoPayments.id, tx.select({ id: restoPaymentOrders.paymentId }).from(restoPaymentOrders).where(eq(restoPaymentOrders.orderId, orderId))),
        eq(restoPayments.method, 'platform'), eq(restoPayments.status, 'captured'),
    )).orderBy(asc(restoPayments.id)).for('update');
    if (rows.length === 0) return [];
    const [shift] = await tx.select({ id: restoShifts.id }).from(restoShifts).where(and(eq(restoShifts.locationId, rows[0].locationId), eq(restoShifts.status, 'open'))).limit(1).for('share');
    const events: DomainEventEnvelope[] = [];
    for (const row of rows) {
        await tx.update(restoPayments).set({ status: 'refunded', refundShiftId: shift?.id ?? null, refundedAt: now, refundReason: reason, updatedAt: now }).where(eq(restoPayments.id, row.id));
        events.push(buildEvent(paymentRefundedV1, { ...context, locationId: row.locationId }, {
            aggregateId: row.id, payload: { orderIds: [orderId], method: 'platform', amountMinor: row.amountMinor, tipMinor: row.tipMinor, currency: row.currency, reason },
        }));
    }
    await refreshPaid(tx, [orderId], now);
    return events;
}

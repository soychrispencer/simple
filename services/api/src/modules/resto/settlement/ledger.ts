import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { restoOrderItems, restoOrders, restoPaymentItems, restoPaymentOrders, restoPayments } from '../../../db/schema/resto.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { paymentLinkCancelledV1 } from './events.js';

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

/** Anula los enlaces pendientes de estos pedidos (ya bloqueados por quien llama). */
export async function cancelPendingLinks(tx: any, context: CommandContext, orderIds: string[]): Promise<DomainEventEnvelope[]> {
    const links = await pendingLinksFor(tx, orderIds, { forUpdate: true });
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

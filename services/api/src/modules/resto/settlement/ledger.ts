import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { restoOrders, restoPaymentOrders, restoPayments } from '../../../db/schema/resto.js';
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
 * `paid_at` se deriva siempre de los cobros vigentes: un pedido está pagado
 * mientras exista un cobro capturado que lo cubra.
 */
export async function refreshPaidAt(tx: any, orderIds: string[], now: Date): Promise<void> {
    if (orderIds.length === 0) return;
    const covered: Array<{ orderId: string }> = await tx.selectDistinct({ orderId: restoPaymentOrders.orderId })
        .from(restoPaymentOrders)
        .innerJoin(restoPayments, eq(restoPayments.id, restoPaymentOrders.paymentId))
        .where(and(inArray(restoPaymentOrders.orderId, orderIds), eq(restoPayments.status, 'captured')));
    const paid = new Set(covered.map((row) => row.orderId));
    const paidIds = orderIds.filter((id) => paid.has(id));
    const unpaidIds = orderIds.filter((id) => !paid.has(id));
    if (paidIds.length > 0) {
        await tx.update(restoOrders)
            .set({ paidAt: sql`coalesce(${restoOrders.paidAt}, ${now.toISOString()}::timestamptz)`, updatedAt: now })
            .where(inArray(restoOrders.id, paidIds));
    }
    if (unpaidIds.length > 0) {
        await tx.update(restoOrders).set({ paidAt: null, updatedAt: now }).where(inArray(restoOrders.id, unpaidIds));
    }
}

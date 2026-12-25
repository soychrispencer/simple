import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { restoLocations, restoLoyaltyEntries, restoOrders } from '../../../db/schema/resto.js';
import type { OutboxHandler } from '../../platform/domain/outbox.js';
import type { LoyaltySettings } from '../shared/customer-settings.js';
import { parseLocationSettings } from '../shared/flags.js';
import type { RestoLocationRow } from '../tenant/service.js';
import { addPoints, customersEnabled } from './benefits.js';

type OrderRow = typeof restoOrders.$inferSelect;

export type PublicLoyaltyDto = { kind: LoyaltySettings['kind']; goal: number; rewardMinor: number; /** Lo que suma este pedido al pagarlo. */ earns: number; joined: boolean };

/** Puntos por lo que se paga en productos; el despacho no suma. */
export function pointsFor(order: Pick<OrderRow, 'totalMinor' | 'deliveryFeeMinor'>, program: LoyaltySettings): number {
    const spent = order.totalMinor - order.deliveryFeeMinor;
    if (spent <= 0) return 0;
    return program.kind === 'visits' ? 1 : Math.floor(spent / program.earnMinor);
}

/** Lo que ve el cliente en su seguimiento. Su saldo no: bastaría escribir el teléfono de otro para verlo. */
export function publicLoyalty(order: OrderRow, location: RestoLocationRow): PublicLoyaltyDto | null {
    const { loyalty } = parseLocationSettings(location.settings);
    if (!loyalty.enabled || !customersEnabled(location) || order.status === 'cancelled') return null;
    return { kind: loyalty.kind, goal: loyalty.goal, rewardMinor: loyalty.rewardMinor, earns: pointsFor(order, loyalty), joined: order.customerId !== null };
}

/** Deja los puntos del pedido como corresponde: los suma cuando está pagado y los quita si se devolvió. */
export async function syncOrderPoints(tx: any, orderId: string, now: Date): Promise<void> {
    const [order]: OrderRow[] = await tx.select().from(restoOrders).where(eq(restoOrders.id, orderId)).limit(1);
    if (!order) return;
    const entries: Array<{ customerId: string; total: number }> = await tx.select({ customerId: restoLoyaltyEntries.customerId, total: sql<number>`sum(${restoLoyaltyEntries.points})::int` })
        .from(restoLoyaltyEntries).where(and(eq(restoLoyaltyEntries.orderId, orderId), eq(restoLoyaltyEntries.kind, 'earn'))).groupBy(restoLoyaltyEntries.customerId);
    const earned = order.paidAt && order.status !== 'cancelled' ? order.customerId : null;
    for (const entry of entries) {
        if (entry.total > 0 && entry.customerId !== earned) await addPoints(tx, { customerId: entry.customerId, locationId: order.locationId, orderId, kind: 'earn', points: -entry.total, reason: 'Pedido devuelto', now });
    }
    if (!earned || entries.some((entry) => entry.customerId === earned && entry.total > 0)) return;
    const [location]: RestoLocationRow[] = await tx.select().from(restoLocations).where(eq(restoLocations.id, order.locationId)).limit(1);
    const { loyalty } = parseLocationSettings(location.settings);
    if (!loyalty.enabled || !customersEnabled(location)) return;
    if (loyalty.kind === 'visits') {
        // Dos rondas en la misma noche son una visita.
        const [same] = await tx.select({ id: restoLoyaltyEntries.id }).from(restoLoyaltyEntries)
            .innerJoin(restoOrders, eq(restoOrders.id, restoLoyaltyEntries.orderId))
            .where(and(
                eq(restoLoyaltyEntries.customerId, earned), eq(restoLoyaltyEntries.kind, 'earn'), gt(restoLoyaltyEntries.points, 0), ne(restoLoyaltyEntries.orderId, orderId),
                sql`${restoOrders.paidAt} is not null and (${restoOrders.placedAt} at time zone ${location.timezone})::date = (${order.placedAt.toISOString()}::timestamptz at time zone ${location.timezone})::date`,
            )).limit(1);
        if (same) return;
    }
    const points = pointsFor(order, loyalty);
    if (points > 0) await addPoints(tx, { customerId: earned, locationId: order.locationId, orderId, kind: 'earn', points, now });
}

/** Va por el outbox: un problema con los puntos nunca impide cobrar. */
export const restoLoyaltyHandler: OutboxHandler = {
    name: 'resto.loyalty',
    accepts: (event) => event.vertical === 'resto' && ['payment.captured', 'payment.refunded', 'order.customer_set'].includes(event.type),
    async handle(event, tx) {
        const ids = event.type === 'order.customer_set' ? [event.aggregateId] : (event.payload as { orderIds: string[] }).orderIds;
        // Mismo orden de bloqueo que los cobros.
        const rows: Array<{ id: string }> = await tx.select({ id: restoOrders.id }).from(restoOrders).where(inArray(restoOrders.id, ids)).orderBy(restoOrders.id).for('update');
        for (const { id } of rows) await syncOrderPoints(tx, id, new Date());
    },
};

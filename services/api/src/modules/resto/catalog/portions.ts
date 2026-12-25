import { and, eq, inArray } from 'drizzle-orm';
import { restoProductAvailability, type RestoOrderItemModifier } from '../../../db/schema/resto.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { availabilityChangedV1 } from './events.js';

type Line = { productId: string | null; quantity: number; modifiers: RestoOrderItemModifier[] | null };

/** Unidades por producto, contando los que van dentro de un combo. */
export function unitsByProduct(lines: readonly Line[]): Map<string, number> {
    const units = new Map<string, number>();
    const add = (id: string, quantity: number) => units.set(id, (units.get(id) ?? 0) + quantity);
    for (const line of lines) {
        if (line.productId) add(line.productId, line.quantity);
        for (const modifier of line.modifiers ?? []) if (modifier.productId) add(modifier.productId, line.quantity);
    }
    return units;
}

async function countedRows(tx: any, locationId: string, units: Map<string, number>) {
    if (units.size === 0) return [];
    const rows: Array<typeof restoProductAvailability.$inferSelect> = await tx.select().from(restoProductAvailability)
        .where(and(eq(restoProductAvailability.locationId, locationId), inArray(restoProductAvailability.productId, [...units.keys()])))
        .orderBy(restoProductAvailability.productId)
        .for('update');
    return rows.filter((row) => row.remaining !== null) as Array<typeof restoProductAvailability.$inferSelect & { remaining: number }>;
}

/** Descuenta porciones; al llegar a 0 el producto queda agotado. Quien llama ya validó que alcanza y guarda los eventos. */
export async function takePortions(tx: any, context: CommandContext, locationId: string, lines: readonly Line[]): Promise<DomainEventEnvelope[]> {
    const units = unitsByProduct(lines);
    const events: DomainEventEnvelope[] = [];
    for (const row of await countedRows(tx, locationId, units)) {
        const remaining = Math.max(0, row.remaining - units.get(row.productId)!);
        await tx.update(restoProductAvailability).set({ remaining, ...(remaining === 0 ? { available: false, byStock: false } : {}), updatedAt: new Date() })
            .where(and(eq(restoProductAvailability.productId, row.productId), eq(restoProductAvailability.locationId, locationId)));
        if (remaining === 0 && row.available) events.push(buildEvent(availabilityChangedV1, { ...context, locationId }, { aggregateId: row.productId, payload: { available: false } }));
    }
    return events;
}

/** Devuelve porciones de un pedido anulado que nadie alcanzó a preparar. */
export async function returnPortions(tx: any, context: CommandContext, locationId: string, lines: readonly Line[]): Promise<DomainEventEnvelope[]> {
    const units = unitsByProduct(lines);
    const events: DomainEventEnvelope[] = [];
    for (const row of await countedRows(tx, locationId, units)) {
        // Si alguien lo marcó agotado con porciones en la cuenta, sigue agotado.
        const back = row.remaining === 0 && !row.available;
        await tx.update(restoProductAvailability).set({ remaining: row.remaining + units.get(row.productId)!, ...(back ? { available: true } : {}), updatedAt: new Date() })
            .where(and(eq(restoProductAvailability.productId, row.productId), eq(restoProductAvailability.locationId, locationId)));
        if (back) events.push(buildEvent(availabilityChangedV1, { ...context, locationId }, { aggregateId: row.productId, payload: { available: true } }));
    }
    return events;
}

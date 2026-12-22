import { and, asc, eq, inArray } from 'drizzle-orm';
import {
    restoIngredients,
    restoIngredientStock,
    restoProductAvailability,
    restoRecipeItems,
    restoStockMovements,
    type RestoStockKind,
} from '../../../db/schema/resto.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { availabilityChangedV1 } from '../catalog/events.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import type { RestoLocationRow } from '../tenant/service.js';

export type StockEntry = { ingredientId: string; quantity: number };
export type StockSource = { kind: RestoStockKind; orderId?: string; purchaseId?: string; reason?: string | null; userId?: string | null };
type StockRow = typeof restoIngredientStock.$inferSelect;

export const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** El módulo está liberado y el local lo activó. */
export function tracksStock(location: Pick<RestoLocationRow, 'settings'>): boolean {
    const settings = parseLocationSettings(location.settings);
    return settings.capabilities.hasInventory && isRestoFeatureEnabled(settings, 'inventory');
}

/** Bloquea las existencias en orden, creando las que falten: dos ventas a la vez no se pisan. */
export async function lockStock(tx: any, locationId: string, ingredientIds: string[]): Promise<Map<string, StockRow>> {
    const ids = [...new Set(ingredientIds)].sort();
    if (ids.length === 0) return new Map();
    await tx.insert(restoIngredientStock).values(ids.map((ingredientId) => ({ ingredientId, locationId }))).onConflictDoNothing();
    const rows: StockRow[] = await tx.select().from(restoIngredientStock)
        .where(and(eq(restoIngredientStock.locationId, locationId), inArray(restoIngredientStock.ingredientId, ids)))
        .orderBy(asc(restoIngredientStock.ingredientId))
        .for('update');
    return new Map(rows.map((row) => [row.ingredientId, row]));
}

/** Suma las líneas del mismo ingrediente: el libro lleva una por ingrediente y origen. */
export function mergeEntries(entries: StockEntry[]): StockEntry[] {
    const byId = new Map<string, number>();
    for (const entry of entries) byId.set(entry.ingredientId, round3((byId.get(entry.ingredientId) ?? 0) + entry.quantity));
    return [...byId].map(([ingredientId, quantity]) => ({ ingredientId, quantity })).filter((entry) => entry.quantity !== 0);
}

/**
 * Única forma de mover existencias: actualiza la cantidad, escribe el libro y ajusta qué
 * productos quedan agotados. `costs` trae el nuevo costo promedio cuando es una compra.
 */
export async function moveStock(
    tx: any,
    context: CommandContext,
    location: RestoLocationRow,
    entries: StockEntry[],
    source: StockSource,
    options: { locked?: Map<string, StockRow>; costs?: Map<string, number> } = {},
): Promise<DomainEventEnvelope[]> {
    const moves = mergeEntries(entries);
    if (moves.length === 0) return [];
    const now = context.now ?? new Date();
    const stock = options.locked ?? await lockStock(tx, location.id, moves.map((move) => move.ingredientId));
    const before = new Map<string, number>();
    const after = new Map<string, number>();
    for (const move of moves) {
        const row = stock.get(move.ingredientId);
        if (!row) continue;
        const balance = round3(row.onHand + move.quantity);
        const unitCostMinor = options.costs?.get(move.ingredientId) ?? row.unitCostMinor;
        before.set(move.ingredientId, row.onHand);
        after.set(move.ingredientId, balance);
        await tx.update(restoIngredientStock)
            .set({ onHand: balance, unitCostMinor, updatedAt: now, ...(source.kind === 'count' ? { countedAt: now } : {}) })
            .where(and(eq(restoIngredientStock.ingredientId, move.ingredientId), eq(restoIngredientStock.locationId, location.id)));
        await tx.insert(restoStockMovements).values({
            locationId: location.id,
            ingredientId: move.ingredientId,
            kind: source.kind,
            quantity: move.quantity,
            balance,
            unitCostMinor,
            orderId: source.orderId ?? null,
            purchaseId: source.purchaseId ?? null,
            reason: source.reason ?? null,
            createdByUserId: source.userId ?? null,
            createdAt: now,
        });
    }
    return syncSoldOut(tx, context, location, before, after);
}

/**
 * Agota un producto cuando deja de alcanzar para una porción y lo repone cuando vuelve a alcanzar.
 * Solo actúa al cruzar ese límite: si el equipo lo cambia a mano, su decisión se respeta.
 */
async function syncSoldOut(tx: any, context: CommandContext, location: RestoLocationRow, before: Map<string, number>, after: Map<string, number>): Promise<DomainEventEnvelope[]> {
    if (!parseLocationSettings(location.settings).autoSoldOut || after.size === 0) return [];
    const touched: Array<{ productId: string }> = await tx.selectDistinct({ productId: restoRecipeItems.productId }).from(restoRecipeItems)
        .where(inArray(restoRecipeItems.ingredientId, [...after.keys()]));
    if (touched.length === 0) return [];
    const rows: Array<{ productId: string; ingredientId: string; optionId: string | null; quantity: number; onHand: number | null }> = await tx.select({
        productId: restoRecipeItems.productId,
        ingredientId: restoRecipeItems.ingredientId,
        optionId: restoRecipeItems.optionId,
        quantity: restoRecipeItems.quantity,
        onHand: restoIngredientStock.onHand,
    }).from(restoRecipeItems)
        .innerJoin(restoIngredients, and(eq(restoIngredients.id, restoRecipeItems.ingredientId), eq(restoIngredients.status, 'active')))
        .leftJoin(restoIngredientStock, and(eq(restoIngredientStock.ingredientId, restoRecipeItems.ingredientId), eq(restoIngredientStock.locationId, location.id)))
        .where(inArray(restoRecipeItems.productId, touched.map((row) => row.productId).sort()));

    const base = new Map<string, typeof rows>();
    for (const row of rows) if (row.optionId === null) base.set(row.productId, [...(base.get(row.productId) ?? []), row]);
    const enough = (items: typeof rows, at: Map<string, number>) => items.every((item) => (at.get(item.ingredientId) ?? item.onHand ?? 0) >= item.quantity);

    const events: DomainEventEnvelope[] = [];
    for (const [productId, items] of [...base].sort(([a], [b]) => a.localeCompare(b))) {
        const had = enough(items, before);
        const has = enough(items, after);
        if (had === has) continue;
        const [current] = await tx.select().from(restoProductAvailability)
            .where(and(eq(restoProductAvailability.productId, productId), eq(restoProductAvailability.locationId, location.id)))
            .limit(1)
            .for('update');
        const available = current?.available ?? true;
        // Al reponer, solo vuelve a la venta lo que agotó el inventario.
        if (available === has || (has && !current?.byStock)) continue;
        await tx.insert(restoProductAvailability)
            .values({ productId, locationId: location.id, available: has, byStock: !has })
            .onConflictDoUpdate({
                target: [restoProductAvailability.productId, restoProductAvailability.locationId],
                set: { available: has, byStock: !has, updatedAt: new Date() },
            });
        events.push(buildEvent(availabilityChangedV1, { ...context, actor: { type: 'system' }, locationId: location.id }, { aggregateId: productId, payload: { available: has } }));
    }
    return events;
}

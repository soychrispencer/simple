import { and, asc, eq, inArray } from 'drizzle-orm';
import { restoIngredients, restoIngredientStock, restoPreparationItems } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { preparationChangedV1, stockProducedV1 } from './events.js';
import type { PreparationInput, ProduceInput } from './schemas.js';
import { assertIngredients, averageCost, loadIngredient } from './service.js';
import { lockStock, moveStock, round3 } from './stock.js';

type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };
type Item = { preparationId: string; ingredientId: string; quantity: number };

/** ¿Alguno de estos ingredientes termina llevando la preparación? Una salsa no puede llevar la salsa. */
export function usesPreparation(items: Item[], from: string[], preparationId: string): boolean {
    const seen = new Set<string>();
    const queue = [...from];
    while (queue.length > 0) {
        const id = queue.pop()!;
        if (id === preparationId) return true;
        if (seen.has(id)) continue;
        seen.add(id);
        queue.push(...items.filter((item) => item.preparationId === id).map((item) => item.ingredientId));
    }
    return false;
}

const costOf = (items: Array<{ ingredientId: string; quantity: number }>, stock: Map<string, { unitCostMinor: number | null }>): number | null =>
    items.reduce<number | null>((sum, item) => {
        const unit = stock.get(item.ingredientId)?.unitCostMinor ?? null;
        return sum === null || unit === null ? null : sum + item.quantity * unit;
    }, 0);

/** Guarda la receta de una preparación. Sin ingredientes vuelve a ser un ingrediente que se compra. */
export async function setPreparationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, ingredientId: string, input: PreparationInput): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadIngredient(tx, actor, ingredientId, true);
    const ids = input.items.map((item) => item.ingredientId);
    await assertIngredients(tx, actor, ids);
    if (ids.length > 0) {
        const all: Item[] = await tx.select({ preparationId: restoPreparationItems.preparationId, ingredientId: restoPreparationItems.ingredientId, quantity: restoPreparationItems.quantity })
            .from(restoPreparationItems).innerJoin(restoIngredients, eq(restoIngredients.id, restoPreparationItems.preparationId))
            .where(eq(restoIngredients.accountId, actor.businessId));
        if (usesPreparation(all, ids, row.id)) throw new DomainError('validation', `${row.name} no puede llevar una preparación que ya la usa.`);
    }
    await tx.delete(restoPreparationItems).where(eq(restoPreparationItems.preparationId, row.id));
    if (ids.length > 0) await tx.insert(restoPreparationItems).values(input.items.map((item, position) => ({ ...item, preparationId: row.id, position })));
    await tx.update(restoIngredients).set({ yieldQuantity: ids.length > 0 ? input.yieldQuantity : null, updatedAt: new Date() }).where(eq(restoIngredients.id, row.id));

    // Un costo estimado desde ya: así los platos que la usan muestran su margen antes de la primera producción.
    if (ids.length > 0) {
        const stock = await lockStock(tx, location.id, [row.id, ...ids]);
        const cost = costOf(input.items, stock);
        if (stock.get(row.id)!.unitCostMinor === null && cost !== null) {
            await tx.update(restoIngredientStock).set({ unitCostMinor: Math.round((cost / input.yieldQuantity) * 1e6) / 1e6, updatedAt: new Date() })
                .where(and(eq(restoIngredientStock.ingredientId, row.id), eq(restoIngredientStock.locationId, location.id)));
        }
    }
    const events = [buildEvent(preparationChangedV1, context, { aggregateId: row.id, payload: { ingredients: ids.length } })];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

/** Se cocinó: salen los ingredientes y entra lo que rindió, con el costo de lo que se usó. */
export async function produceCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, ingredientId: string, input: ProduceInput): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'stock:write');
    const row = await loadIngredient(tx, actor, ingredientId, true);
    const recipe: Array<{ ingredientId: string; quantity: number }> = await tx.select({ ingredientId: restoPreparationItems.ingredientId, quantity: restoPreparationItems.quantity })
        .from(restoPreparationItems).where(eq(restoPreparationItems.preparationId, row.id)).orderBy(asc(restoPreparationItems.position));
    if (recipe.length === 0) throw new DomainError('precondition_failed', `Primero guarda la receta de ${row.name}.`);
    const used = recipe.map((item) => ({ ingredientId: item.ingredientId, quantity: round3(item.quantity * input.batches) }));
    const locked = await lockStock(tx, location.id, [row.id, ...used.map((item) => item.ingredientId)]);
    const cost = costOf(used, locked);
    const stock = locked.get(row.id)!;
    const costs = cost === null ? undefined : new Map([[row.id, averageCost(stock.onHand, stock.unitCostMinor, input.produced, cost)]]);
    const events = [
        buildEvent(stockProducedV1, context, { aggregateId: row.id, payload: { batches: input.batches, produced: input.produced } }),
        ...await moveStock(tx, context, location, [...used.map((item) => ({ ingredientId: item.ingredientId, quantity: -item.quantity })), { ingredientId: row.id, quantity: input.produced }],
            { kind: 'production', reason: row.name, userId: actor.userId }, { locked, costs }),
    ];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

/** Recetas de las preparaciones del negocio, por preparación. */
export async function preparationItems(db: any, ids: string[]): Promise<Map<string, Array<{ ingredientId: string; quantity: number }>>> {
    const result = new Map<string, Array<{ ingredientId: string; quantity: number }>>();
    if (ids.length === 0) return result;
    const rows: Item[] = await db.select({ preparationId: restoPreparationItems.preparationId, ingredientId: restoPreparationItems.ingredientId, quantity: restoPreparationItems.quantity })
        .from(restoPreparationItems).where(inArray(restoPreparationItems.preparationId, ids)).orderBy(asc(restoPreparationItems.position));
    for (const { preparationId, ...item } of rows) result.set(preparationId, [...(result.get(preparationId) ?? []), item]);
    return result;
}

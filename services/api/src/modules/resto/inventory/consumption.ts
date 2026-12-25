import { and, eq, inArray } from 'drizzle-orm';
import {
    restoIngredients,
    restoLocations,
    restoOrderItems,
    restoOrders,
    restoRecipeItems,
    restoStockMovements,
    type RestoOrderItemModifier,
} from '../../../db/schema/resto.js';
import type { CommandContext } from '../../platform/domain/events.js';
import { writeOutbox, type OutboxHandler } from '../../platform/domain/outbox.js';
import { unitsByProduct } from '../catalog/portions.js';
import { loadModifierGroups, type ModifierGroupDto } from '../catalog/service.js';
import { moveStock, tracksStock, type StockEntry } from './stock.js';

type SoldItem = { productId: string | null; quantity: number; modifiers: RestoOrderItemModifier[] };
type RecipeRow = { productId: string; optionId: string | null; ingredientId: string; quantity: number };

/** Lo que consume una venta: la receta base más la de las opciones elegidas (el pedido las guarda por nombre). */
export function consumptionOf(items: SoldItem[], recipes: RecipeRow[], groups: Map<string, ModifierGroupDto[]>): StockEntry[] {
    const byProduct = new Map<string, RecipeRow[]>();
    for (const row of recipes) byProduct.set(row.productId, [...(byProduct.get(row.productId) ?? []), row]);
    // Un combo gasta también la receta de los productos que lleva dentro.
    const sold = items.flatMap((item): SoldItem[] => [item, ...item.modifiers.filter((modifier) => modifier.productId).map((modifier) => ({ productId: modifier.productId!, quantity: item.quantity, modifiers: [] }))]);
    return sold.flatMap((item) => {
        const recipe = item.productId ? byProduct.get(item.productId) : undefined;
        if (!recipe) return [];
        const chosen = new Set((groups.get(item.productId as string) ?? []).flatMap((group) => group.options
            .filter((option) => item.modifiers.some((modifier) => modifier.group === group.name && modifier.option === option.name))
            .map((option) => option.id)));
        return recipe.filter((row) => row.optionId === null || chosen.has(row.optionId))
            .map((row) => ({ ingredientId: row.ingredientId, quantity: row.quantity * item.quantity }));
    });
}

/**
 * Descuenta al entrar el pedido y repone si se anula antes de prepararlo. Va por el outbox: un
 * problema de inventario nunca impide vender, y una reentrega no descuenta dos veces.
 */
export const restoStockHandler: OutboxHandler = {
    name: 'resto.stock',
    accepts: (event) => event.vertical === 'resto' && ['order.placed', 'order.cancelled'].includes(event.type),
    async handle(event, tx) {
        const [location] = await tx.select().from(restoLocations).where(eq(restoLocations.id, event.locationId as string)).limit(1);
        if (!location || !tracksStock(location)) return;
        const orderId = event.aggregateId;
        const context: CommandContext = { ...event, actor: { type: 'system' }, causationId: event.id, now: new Date() };

        if (event.type === 'order.cancelled') {
            // Si la cocina ya lo tomó, los ingredientes se usaron.
            if ((event.payload as { from?: string }).from !== 'received') return;
            const sold: StockEntry[] = await tx.select({ ingredientId: restoStockMovements.ingredientId, quantity: restoStockMovements.quantity }).from(restoStockMovements)
                .where(and(eq(restoStockMovements.orderId, orderId), eq(restoStockMovements.kind, 'sale')));
            const events = await moveStock(tx, context, location, sold.map((row) => ({ ...row, quantity: -row.quantity })), { kind: 'sale_reversal', orderId });
            await writeOutbox(tx, events);
            return;
        }

        const [order] = await tx.select({ status: restoOrders.status, acceptedAt: restoOrders.acceptedAt }).from(restoOrders).where(eq(restoOrders.id, orderId)).limit(1);
        if (!order || (order.status === 'cancelled' && !order.acceptedAt)) return;
        const items: SoldItem[] = await tx.select({ productId: restoOrderItems.productId, quantity: restoOrderItems.quantity, modifiers: restoOrderItems.modifiers })
            .from(restoOrderItems).where(eq(restoOrderItems.orderId, orderId));
        const productIds = [...unitsByProduct(items).keys()];
        if (productIds.length === 0) return;
        const recipes: RecipeRow[] = await tx.select({
            productId: restoRecipeItems.productId,
            optionId: restoRecipeItems.optionId,
            ingredientId: restoRecipeItems.ingredientId,
            quantity: restoRecipeItems.quantity,
        }).from(restoRecipeItems)
            .innerJoin(restoIngredients, and(eq(restoIngredients.id, restoRecipeItems.ingredientId), eq(restoIngredients.status, 'active')))
            .where(inArray(restoRecipeItems.productId, productIds));
        if (recipes.length === 0) return;
        const needs = consumptionOf(items, recipes, await loadModifierGroups(tx, productIds));
        const events = await moveStock(tx, context, location, needs.map((need) => ({ ...need, quantity: -need.quantity })), { kind: 'sale', orderId });
        await writeOutbox(tx, events);
    },
};

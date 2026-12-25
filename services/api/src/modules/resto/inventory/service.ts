import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
    restoIngredients,
    restoIngredientStock,
    restoModifierGroups,
    restoModifierOptions,
    restoOffers,
    restoOrders,
    restoPreparationItems,
    restoProductAvailability,
    restoProducts,
    restoPurchases,
    restoRecipeItems,
    restoStockMovements,
    type RestoPurchaseLine,
    type RestoStockKind,
    type RestoUnit,
} from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { decideAiRun } from '../ai/runs.js';
import { expenseFromPurchase } from '../finance/expenses.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { nameOf, userNames } from '../shared/users.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { ingredientArchivedV1, ingredientCreatedV1, ingredientUpdatedV1, purchaseRecordedV1, recipeChangedV1, stockCountedV1, stockWastedV1 } from './events.js';
import type { CountInput, CreateIngredientInput, PurchaseInput, RecipeInput, UpdateIngredientInput, WasteInput } from './schemas.js';
import { preparationItems } from './preparations.js';
import { lockStock, moveStock, round3 } from './stock.js';

type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };
type IngredientRow = typeof restoIngredients.$inferSelect;

export type IngredientDto = {
    id: string;
    name: string;
    unit: RestoUnit;
    onHand: number;
    minimum: number;
    /** `out`: no queda · `low`: bajo el mínimo. */
    level: 'ok' | 'low' | 'out';
    /** null = sin costo registrado, o la persona no puede ver costos. */
    unitCostMinor: number | null;
    valueMinor: number | null;
    /** En cuántos productos se usa. */
    recipes: number;
    /** Su receta, si se prepara en la cocina. null = se compra. */
    preparation: { yieldQuantity: number; items: Array<{ ingredientId: string; quantity: number }> } | null;
    countedAt: string | null;
};

export type InventoryDto = {
    ingredients: IngredientDto[];
    /** Valor de lo que hay. null si no puede ver costos. */
    valueMinor: number | null;
    canSeeCosts: boolean;
};

export type RecipeItemDto = { ingredientId: string; optionId: string | null; quantity: number };
export type ProductCostDto = {
    productId: string;
    name: string;
    items: RecipeItemDto[];
    options: Array<{ id: string; group: string; name: string }>;
    /** Precio de venta sin impuesto: así se compara con costos sin impuesto. */
    netPriceMinor: number | null;
    /** null = falta la receta o el costo de algún ingrediente. */
    costMinor: number | null;
    marginMinor: number | null;
    marginPercent: number | null;
    soldOutByStock: boolean;
};

export type MovementDto = {
    id: string;
    kind: RestoStockKind;
    quantity: number;
    balance: number;
    orderNumber: number | null;
    supplier: string | null;
    reason: string | null;
    by: string | null;
    createdAt: string;
};

export type PurchaseDto = { id: string; supplier: string | null; documentNumber: string | null; purchasedOn: string; totalMinor: number; lines: RestoPurchaseLine[]; by: string | null; createdAt: string };

export async function loadInventoryLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId);
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'inventory')) {
        throw new DomainError('feature_disabled', 'El inventario aún no está disponible para este local.');
    }
    return location;
}

const canSeeCosts = (actor: RestoActor) => actor.permissions.includes('sensitive:read');

function isUniqueViolation(error: unknown): boolean {
    const candidate = error as { code?: string; cause?: { code?: string } };
    return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

const duplicateName = () => new DomainError('conflict', 'Ya tienes un ingrediente con ese nombre.', { fieldErrors: { name: 'Ese nombre ya existe.' } });

// ── Lecturas ──────────────────────────────────────────────────────────────────

export async function getInventory(db: any, actor: RestoActor, location: RestoLocationRow): Promise<InventoryDto> {
    const costs = canSeeCosts(actor);
    const rows: Array<{ ingredient: IngredientRow; stock: typeof restoIngredientStock.$inferSelect | null; recipes: number }> = await db.select({
        ingredient: restoIngredients,
        stock: restoIngredientStock,
        recipes: sql<number>`(select count(distinct r.product_id)::int from resto_recipe_items r join resto_products p on p.id = r.product_id and p.status <> 'archived' where r.ingredient_id = ${restoIngredients.id})`,
    }).from(restoIngredients)
        .leftJoin(restoIngredientStock, and(eq(restoIngredientStock.ingredientId, restoIngredients.id), eq(restoIngredientStock.locationId, location.id)))
        .where(and(eq(restoIngredients.accountId, actor.businessId), eq(restoIngredients.status, 'active')))
        .orderBy(asc(sql`lower(${restoIngredients.name})`));
    const preparations = await preparationItems(db, rows.filter((row) => row.ingredient.yieldQuantity !== null).map((row) => row.ingredient.id));
    const ingredients = rows.map(({ ingredient, stock, recipes }): IngredientDto => {
        const onHand = stock?.onHand ?? 0;
        const minimum = stock?.minimum ?? 0;
        const unitCostMinor = costs ? stock?.unitCostMinor ?? null : null;
        return {
            id: ingredient.id,
            name: ingredient.name,
            unit: ingredient.unit,
            onHand,
            minimum,
            level: onHand <= 0 ? 'out' : onHand < minimum ? 'low' : 'ok',
            unitCostMinor,
            valueMinor: unitCostMinor === null ? null : Math.round(Math.max(0, onHand) * unitCostMinor),
            recipes,
            preparation: ingredient.yieldQuantity === null ? null : { yieldQuantity: ingredient.yieldQuantity, items: preparations.get(ingredient.id) ?? [] },
            countedAt: stock?.countedAt?.toISOString() ?? null,
        };
    });
    return { ingredients, valueMinor: costs ? ingredients.reduce((sum, item) => sum + (item.valueMinor ?? 0), 0) : null, canSeeCosts: costs };
}

/** Receta, costo y margen de cada producto de la carta en este local. */
export async function getProductCosts(db: any, actor: RestoActor, location: RestoLocationRow): Promise<ProductCostDto[]> {
    requirePermission(actor, 'sensitive:read');
    const settings = parseLocationSettings(location.settings);
    const products: Array<{ id: string; name: string; amountMinor: number | null; byStock: boolean | null }> = await db.select({
        id: restoProducts.id,
        name: restoProducts.name,
        amountMinor: restoOffers.amountMinor,
        byStock: restoProductAvailability.byStock,
    }).from(restoProducts)
        .leftJoin(restoOffers, and(eq(restoOffers.productId, restoProducts.id), eq(restoOffers.locationId, location.id)))
        .leftJoin(restoProductAvailability, and(eq(restoProductAvailability.productId, restoProducts.id), eq(restoProductAvailability.locationId, location.id)))
        .where(and(eq(restoProducts.accountId, actor.businessId), ne(restoProducts.status, 'archived')))
        .orderBy(asc(restoProducts.position), asc(restoProducts.createdAt));
    if (products.length === 0) return [];
    const ids = products.map((product) => product.id);
    const [items, options] = await Promise.all([
        db.select({ productId: restoRecipeItems.productId, ingredientId: restoRecipeItems.ingredientId, optionId: restoRecipeItems.optionId, quantity: restoRecipeItems.quantity, unitCostMinor: restoIngredientStock.unitCostMinor })
            .from(restoRecipeItems)
            .innerJoin(restoIngredients, and(eq(restoIngredients.id, restoRecipeItems.ingredientId), eq(restoIngredients.status, 'active')))
            .leftJoin(restoIngredientStock, and(eq(restoIngredientStock.ingredientId, restoRecipeItems.ingredientId), eq(restoIngredientStock.locationId, location.id)))
            .where(inArray(restoRecipeItems.productId, ids))
            .orderBy(asc(restoRecipeItems.position)),
        db.select({ productId: restoModifierGroups.productId, id: restoModifierOptions.id, group: restoModifierGroups.name, name: restoModifierOptions.name })
            .from(restoModifierOptions)
            .innerJoin(restoModifierGroups, eq(restoModifierGroups.id, restoModifierOptions.groupId))
            .where(inArray(restoModifierGroups.productId, ids))
            .orderBy(asc(restoModifierGroups.position), asc(restoModifierOptions.position)),
    ]);
    return products.map((product) => {
        const recipe = items.filter((item: any) => item.productId === product.id);
        const base = recipe.filter((item: any) => item.optionId === null);
        const costMinor = base.length === 0 || base.some((item: any) => item.unitCostMinor === null) ? null
            : Math.round(base.reduce((sum: number, item: any) => sum + item.quantity * item.unitCostMinor, 0));
        const netPriceMinor = product.amountMinor === null ? null
            : settings.pricesIncludeTax ? Math.round(product.amountMinor / (1 + settings.taxRateBasisPoints / 10_000)) : product.amountMinor;
        const marginMinor = costMinor === null || netPriceMinor === null ? null : netPriceMinor - costMinor;
        return {
            productId: product.id,
            name: product.name,
            items: recipe.map(({ ingredientId, optionId, quantity }: RecipeItemDto) => ({ ingredientId, optionId, quantity })),
            options: options.filter((option: any) => option.productId === product.id).map(({ id, group, name }: any) => ({ id, group, name })),
            netPriceMinor,
            costMinor,
            marginMinor,
            marginPercent: marginMinor === null || !netPriceMinor ? null : Math.round((marginMinor / netPriceMinor) * 100),
            soldOutByStock: product.byStock ?? false,
        };
    });
}

export async function loadIngredient(dbOrTx: any, actor: RestoActor, ingredientId: string, lock = false): Promise<IngredientRow> {
    const query = dbOrTx.select().from(restoIngredients)
        .where(and(eq(restoIngredients.id, ingredientId), eq(restoIngredients.accountId, actor.businessId), eq(restoIngredients.status, 'active')))
        .limit(1);
    const [row] = await (lock ? query.for('update') : query);
    if (!row) throw new DomainError('not_found', 'No encontramos ese ingrediente.');
    return row;
}

/** Exige que todos sean ingredientes activos del negocio. */
export async function assertIngredients(tx: any, actor: RestoActor, ids: string[]): Promise<Map<string, IngredientRow>> {
    const unique = [...new Set(ids)];
    const rows: IngredientRow[] = unique.length === 0 ? [] : await tx.select().from(restoIngredients)
        .where(and(eq(restoIngredients.accountId, actor.businessId), eq(restoIngredients.status, 'active'), inArray(restoIngredients.id, unique)));
    if (rows.length !== unique.length) throw new DomainError('not_found', 'Uno de los ingredientes ya no existe. Recarga el inventario.');
    return new Map(rows.map((row) => [row.id, row]));
}

export async function listMovements(db: any, actor: RestoActor, location: RestoLocationRow, ingredientId: string): Promise<MovementDto[]> {
    await loadIngredient(db, actor, ingredientId);
    const rows = await db.select({ movement: restoStockMovements, orderNumber: restoOrders.number, supplier: restoPurchases.supplier }).from(restoStockMovements)
        .leftJoin(restoOrders, eq(restoOrders.id, restoStockMovements.orderId))
        .leftJoin(restoPurchases, eq(restoPurchases.id, restoStockMovements.purchaseId))
        .where(and(eq(restoStockMovements.ingredientId, ingredientId), eq(restoStockMovements.locationId, location.id)))
        .orderBy(desc(restoStockMovements.createdAt))
        .limit(50);
    const names = await userNames(db, rows.map((row: any) => row.movement.createdByUserId));
    return rows.map(({ movement, orderNumber, supplier }: any) => ({
        id: movement.id,
        kind: movement.kind,
        quantity: movement.quantity,
        balance: movement.balance,
        orderNumber,
        supplier,
        reason: movement.reason,
        by: nameOf(names, movement.createdByUserId),
        createdAt: movement.createdAt.toISOString(),
    }));
}

export async function listPurchases(db: any, actor: RestoActor, location: RestoLocationRow): Promise<PurchaseDto[]> {
    requirePermission(actor, 'sensitive:read');
    const rows = await db.select().from(restoPurchases).where(eq(restoPurchases.locationId, location.id))
        .orderBy(desc(restoPurchases.purchasedOn), desc(restoPurchases.createdAt)).limit(100);
    const names = await userNames(db, rows.map((row: any) => row.createdByUserId));
    return rows.map((row: any) => toPurchaseDto(row, nameOf(names, row.createdByUserId)));
}

const toPurchaseDto = (row: typeof restoPurchases.$inferSelect, by: string | null): PurchaseDto => ({
    id: row.id, supplier: row.supplier, documentNumber: row.documentNumber, purchasedOn: row.purchasedOn,
    totalMinor: row.totalMinor, lines: row.lines, by, createdAt: row.createdAt.toISOString(),
});

// ── Commands ──────────────────────────────────────────────────────────────────

async function insertIngredient(tx: any, actor: RestoActor, name: string, unit: RestoUnit): Promise<IngredientRow> {
    try {
        const [row] = await tx.insert(restoIngredients).values({ accountId: actor.businessId, name, unit }).returning();
        return row;
    } catch (error) {
        if (isUniqueViolation(error)) throw duplicateName();
        throw error;
    }
}

export async function createIngredientCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: CreateIngredientInput): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'catalog:write');
    const row = await insertIngredient(tx, actor, input.name, input.unit);
    await tx.insert(restoIngredientStock).values({ ingredientId: row.id, locationId: location.id, minimum: input.minimum, unitCostMinor: input.unitCostMinor });
    const events = [
        buildEvent(ingredientCreatedV1, context, { aggregateId: row.id, payload: { name: row.name, unit: row.unit } }),
        ...await moveStock(tx, context, location, [{ ingredientId: row.id, quantity: input.onHand }], { kind: 'count', userId: actor.userId, reason: 'Existencia inicial' }),
    ];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

export async function updateIngredientCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, ingredientId: string, input: UpdateIngredientInput): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadIngredient(tx, actor, ingredientId, true);
    const stock = (await lockStock(tx, location.id, [row.id])).get(row.id)!;
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (input.name !== undefined && input.name !== row.name) changes.name = { from: row.name, to: input.name };
    if (input.minimum !== undefined && input.minimum !== stock.minimum) changes.minimum = { from: stock.minimum, to: input.minimum };
    if (input.unitCostMinor !== undefined && input.unitCostMinor !== stock.unitCostMinor) changes.unitCostMinor = { from: stock.unitCostMinor, to: input.unitCostMinor };
    if (Object.keys(changes).length === 0) return { value: { id: row.id }, events: [] };
    try {
        if (changes.name) await tx.update(restoIngredients).set({ name: input.name, updatedAt: new Date() }).where(eq(restoIngredients.id, row.id));
    } catch (error) {
        if (isUniqueViolation(error)) throw duplicateName();
        throw error;
    }
    await tx.update(restoIngredientStock)
        .set({ minimum: input.minimum ?? stock.minimum, unitCostMinor: input.unitCostMinor === undefined ? stock.unitCostMinor : input.unitCostMinor, updatedAt: new Date() })
        .where(and(eq(restoIngredientStock.ingredientId, row.id), eq(restoIngredientStock.locationId, location.id)));
    const events = [buildEvent(ingredientUpdatedV1, context, { aggregateId: row.id, payload: { changes } })];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

export async function archiveIngredientCommand(tx: any, actor: RestoActor, context: CommandContext, ingredientId: string): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'catalog:write');
    const row = await loadIngredient(tx, actor, ingredientId, true);
    const used: Array<{ name: string }> = await tx.selectDistinct({ name: restoProducts.name }).from(restoRecipeItems)
        .innerJoin(restoProducts, and(eq(restoProducts.id, restoRecipeItems.productId), ne(restoProducts.status, 'archived')))
        .where(eq(restoRecipeItems.ingredientId, row.id));
    used.push(...await tx.select({ name: restoIngredients.name }).from(restoPreparationItems)
        .innerJoin(restoIngredients, and(eq(restoIngredients.id, restoPreparationItems.preparationId), eq(restoIngredients.status, 'active')))
        .where(eq(restoPreparationItems.ingredientId, row.id)));
    if (used.length > 0) {
        const names = used.slice(0, 3).map((product) => product.name).join(', ');
        throw new DomainError('precondition_failed', `Primero quítalo de la receta de ${names}${used.length > 3 ? ` y ${used.length - 3} más` : ''}.`);
    }
    await tx.update(restoIngredients).set({ status: 'archived', updatedAt: new Date() }).where(eq(restoIngredients.id, row.id));
    const events = [buildEvent(ingredientArchivedV1, context, { aggregateId: row.id, payload: {} })];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

export async function setRecipeCommand(tx: any, actor: RestoActor, context: CommandContext, productId: string, input: RecipeInput): Promise<CommandOutput<{ productId: string }>> {
    requirePermission(actor, 'catalog:write');
    const [product] = await tx.select({ id: restoProducts.id, status: restoProducts.status }).from(restoProducts)
        .where(and(eq(restoProducts.id, productId), eq(restoProducts.accountId, actor.businessId))).limit(1).for('update');
    if (!product || product.status === 'archived') throw new DomainError('not_found', 'No encontramos ese producto.');
    await assertIngredients(tx, actor, input.items.map((item) => item.ingredientId));
    const optionIds = [...new Set(input.items.map((item) => item.optionId).filter((id): id is string => id !== null))];
    if (optionIds.length > 0) {
        const owned = await tx.select({ id: restoModifierOptions.id }).from(restoModifierOptions)
            .innerJoin(restoModifierGroups, eq(restoModifierGroups.id, restoModifierOptions.groupId))
            .where(and(eq(restoModifierGroups.productId, productId), inArray(restoModifierOptions.id, optionIds)));
        if (owned.length !== optionIds.length) throw new DomainError('not_found', 'Una de las opciones ya no existe. Recarga la receta.');
    }
    await tx.delete(restoRecipeItems).where(eq(restoRecipeItems.productId, productId));
    if (input.items.length > 0) await tx.insert(restoRecipeItems).values(input.items.map((item, position) => ({ ...item, productId, position })));
    const events = [buildEvent(recipeChangedV1, context, { aggregateId: productId, payload: { ingredients: input.items.length } })];
    await writeOutbox(tx, events);
    return { value: { productId }, events };
}

export async function recordWasteCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: WasteInput): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'stock:write');
    const row = await loadIngredient(tx, actor, input.ingredientId);
    const events = [
        buildEvent(stockWastedV1, context, { aggregateId: row.id, payload: { quantity: input.quantity, reason: input.reason } }),
        ...await moveStock(tx, context, location, [{ ingredientId: row.id, quantity: -input.quantity }], { kind: 'waste', reason: input.reason, userId: actor.userId }),
    ];
    await writeOutbox(tx, events);
    return { value: { id: row.id }, events };
}

/** Lo contado manda: la diferencia queda en el libro como ajuste. */
export async function recordCountCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: CountInput): Promise<CommandOutput<{ adjusted: number }>> {
    requirePermission(actor, 'stock:write');
    const ids = input.items.map((item) => item.ingredientId);
    await assertIngredients(tx, actor, ids);
    const locked = await lockStock(tx, location.id, ids);
    const differences = input.items.map((item) => ({ ingredientId: item.ingredientId, counted: item.counted, from: locked.get(item.ingredientId)!.onHand }))
        .filter((item) => item.counted !== item.from);
    const events = [
        ...differences.map((item) => buildEvent(stockCountedV1, context, { aggregateId: item.ingredientId, payload: { from: item.from, to: item.counted } })),
        ...await moveStock(tx, context, location, differences.map((item) => ({ ingredientId: item.ingredientId, quantity: round3(item.counted - item.from) })), { kind: 'count', userId: actor.userId }, { locked }),
    ];
    await tx.update(restoIngredientStock).set({ countedAt: context.now ?? new Date() })
        .where(and(eq(restoIngredientStock.locationId, location.id), inArray(restoIngredientStock.ingredientId, ids)));
    await writeOutbox(tx, events);
    return { value: { adjusted: differences.length }, events };
}

/** Costo promedio ponderado: lo que quedaba a su costo más lo que entra al suyo. */
export function averageCost(onHand: number, unitCostMinor: number | null, quantity: number, totalMinor: number): number {
    const kept = unitCostMinor === null ? 0 : Math.max(0, onHand);
    return Math.round(((kept * (unitCostMinor ?? 0) + totalMinor) / (kept + quantity)) * 1e6) / 1e6;
}

export async function recordPurchaseCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: PurchaseInput): Promise<CommandOutput<PurchaseDto>> {
    requirePermission(actor, 'catalog:write');
    const known = await assertIngredients(tx, actor, input.lines.map((line) => line.ingredientId).filter((id): id is string => id !== null));
    const events: DomainEventEnvelope[] = [];
    const created = new Map<string, IngredientRow>();
    const lines: RestoPurchaseLine[] = [];
    for (const [index, line] of input.lines.entries()) {
        let ingredient = line.ingredientId ? known.get(line.ingredientId)! : created.get(line.name.toLowerCase());
        if (!ingredient) {
            ingredient = await insertIngredient(tx, actor, line.name, line.unit);
            created.set(line.name.toLowerCase(), ingredient);
            events.push(buildEvent(ingredientCreatedV1, context, { aggregateId: ingredient.id, payload: { name: ingredient.name, unit: ingredient.unit } }));
        }
        if (ingredient.unit !== line.unit) {
            throw new DomainError('validation', `Revisa la unidad de ${ingredient.name}.`, { fieldErrors: { [`lines.${index}.quantity`]: 'La unidad no coincide con la del ingrediente.' } });
        }
        lines.push({ ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, quantity: line.quantity, totalMinor: line.totalMinor });
    }
    const totalMinor = lines.reduce((sum, line) => sum + line.totalMinor, 0);
    if (totalMinor > 2_000_000_000) throw new DomainError('validation', 'La compra supera el monto máximo permitido.');

    let purchase: typeof restoPurchases.$inferSelect;
    try {
        [purchase] = await tx.insert(restoPurchases).values({
            accountId: actor.businessId, locationId: location.id, supplier: input.supplier, documentNumber: input.documentNumber,
            purchasedOn: input.purchasedOn, totalMinor, lines, createdByUserId: actor.userId,
        }).returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Esa factura ya está ingresada.', { fieldErrors: { documentNumber: 'Ya ingresaste este documento.' } });
        throw error;
    }

    const byIngredient = new Map<string, { quantity: number; totalMinor: number }>();
    for (const line of lines) {
        const current = byIngredient.get(line.ingredientId) ?? { quantity: 0, totalMinor: 0 };
        byIngredient.set(line.ingredientId, { quantity: round3(current.quantity + line.quantity), totalMinor: current.totalMinor + line.totalMinor });
    }
    const locked = await lockStock(tx, location.id, [...byIngredient.keys()]);
    const costs = new Map([...byIngredient].map(([id, bought]) => {
        const stock = locked.get(id)!;
        return [id, averageCost(stock.onHand, stock.unitCostMinor, bought.quantity, bought.totalMinor)] as const;
    }));
    events.push(...await moveStock(tx, context, location, [...byIngredient].map(([ingredientId, { quantity }]) => ({ ingredientId, quantity })), { kind: 'purchase', purchaseId: purchase.id, userId: actor.userId }, { locked, costs }));
    events.push(buildEvent(purchaseRecordedV1, context, { aggregateId: purchase.id, payload: { supplier: purchase.supplier, lines: lines.length, totalMinor, currency: location.currency } }));
    await expenseFromPurchase(tx, actor, context, location, purchase, input.payment);
    if (input.aiRunId) await decideAiRun(tx, location.id, input.aiRunId, input.aiEdited ? 'edited' : 'accepted');
    await writeOutbox(tx, events);
    const names = await userNames(tx, [actor.userId]);
    return { value: toPurchaseDto(purchase, nameOf(names, actor.userId)), events };
}

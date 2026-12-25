import { z } from 'zod';
import { RESTO_UNITS } from '../../../db/schema/resto.js';
import { defineEvent } from '../../platform/domain/events.js';

/** Inventario. Ver docs/SIMPLERESTO_DOMAIN.md §4. El descuento por venta no emite eventos: ya lo cuenta `order.placed`. */
export const ingredientCreatedV1 = defineEvent('ingredient.created', 1, 'ingredient', z.object({ name: z.string(), unit: z.enum(RESTO_UNITS) }));
export const ingredientUpdatedV1 = defineEvent('ingredient.updated', 1, 'ingredient', z.object({ changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })) }));
export const ingredientArchivedV1 = defineEvent('ingredient.archived', 1, 'ingredient', z.object({}));
export const stockWastedV1 = defineEvent('ingredient.wasted', 1, 'ingredient', z.object({ quantity: z.number().positive(), reason: z.string() }));
export const stockCountedV1 = defineEvent('ingredient.counted', 1, 'ingredient', z.object({ from: z.number(), to: z.number() }));
export const preparationChangedV1 = defineEvent('ingredient.preparation_changed', 1, 'ingredient', z.object({ ingredients: z.number().int().min(0) }));
export const stockProducedV1 = defineEvent('ingredient.produced', 1, 'ingredient', z.object({ batches: z.number().positive(), produced: z.number().positive() }));
/** `label`: el otro local. */
export const transferSentV1 = defineEvent('stock_transfer.sent', 1, 'stock_transfer', z.object({ label: z.string(), lines: z.number().int().positive() }));
export const transferReceivedV1 = defineEvent('stock_transfer.received', 1, 'stock_transfer', z.object({ label: z.string(), lines: z.number().int().positive(), missing: z.number().int().min(0) }));
export const transferCancelledV1 = defineEvent('stock_transfer.cancelled', 1, 'stock_transfer', z.object({ label: z.string() }));
export const recipeChangedV1 = defineEvent('product.recipe_changed', 1, 'product', z.object({ ingredients: z.number().int().min(0) }));
export const purchaseRecordedV1 = defineEvent('purchase.recorded', 1, 'purchase', z.object({ supplier: z.string().nullable(), lines: z.number().int().positive(), totalMinor: z.number().int().min(0), currency: z.string().length(3) }));

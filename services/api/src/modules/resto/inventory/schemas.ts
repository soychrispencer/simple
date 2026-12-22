import { z } from 'zod';
import { RESTO_UNITS } from '../../../db/schema/resto.js';

const MAX_QUANTITY = 1_000_000_000;
const round3 = (value: number) => Math.round(value * 1000) / 1000;
const stock = z.number().finite().min(0, 'Usa una cantidad positiva.').max(MAX_QUANTITY, 'La cantidad es demasiado grande.').transform(round3);
const quantity = stock.refine((value) => value > 0, 'Escribe una cantidad mayor que cero.');
const ingredientName = z.string().trim().min(2, 'Escribe el nombre.').max(80, 'Usa hasta 80 caracteres.');
/** Costo por unidad base (gramo, mililitro o unidad), en unidad mínima de la moneda. */
const unitCost = z.number().finite().min(0).max(1_000_000_000).nullable();
const total = z.number().int('Usa un monto entero.').min(0).max(2_000_000_000);
const optionalText = (max: number) => z.string().trim().max(max, `Usa hasta ${max} caracteres.`).nullable().optional().transform((value) => value || null);

const unique = <T>(items: T[], key: (item: T) => string) => new Set(items.map(key)).size === items.length;

export const createIngredientSchema = z.object({
    name: ingredientName,
    unit: z.enum(RESTO_UNITS),
    onHand: stock.default(0),
    minimum: stock.default(0),
    unitCostMinor: unitCost.default(null),
});
export type CreateIngredientInput = z.infer<typeof createIngredientSchema>;

export const updateIngredientSchema = z.object({
    name: ingredientName.optional(),
    minimum: stock.optional(),
    unitCostMinor: unitCost.optional(),
}).refine((value) => Object.keys(value).length > 0, 'No hay cambios para guardar.');
export type UpdateIngredientInput = z.infer<typeof updateIngredientSchema>;

export const wasteSchema = z.object({ ingredientId: z.string().uuid(), quantity, reason: z.string().trim().min(2, 'Escribe el motivo.').max(120) });
export type WasteInput = z.infer<typeof wasteSchema>;

export const countSchema = z.object({
    items: z.array(z.object({ ingredientId: z.string().uuid(), counted: stock })).min(1, 'Cuenta al menos un ingrediente.').max(500)
        .refine((items) => unique(items, (item) => item.ingredientId), 'Hay un ingrediente repetido.'),
});
export type CountInput = z.infer<typeof countSchema>;

export const recipeSchema = z.object({
    items: z.array(z.object({ ingredientId: z.string().uuid(), optionId: z.string().uuid().nullable().default(null), quantity })).max(100)
        .refine((items) => unique(items, (item) => `${item.optionId}:${item.ingredientId}`), 'Hay un ingrediente repetido.'),
});
export type RecipeInput = z.infer<typeof recipeSchema>;

export const purchaseSchema = z.object({
    supplier: optionalText(120),
    documentNumber: optionalText(40),
    purchasedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Elige la fecha.').refine((value) => {
        const date = new Date(`${value}T00:00:00Z`);
        return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
    }, 'Esa fecha no existe.'),
    lines: z.array(z.object({
        ingredientId: z.string().uuid().nullable(),
        /** Si el ingrediente aún no existe, se crea con estos datos. */
        name: ingredientName,
        unit: z.enum(RESTO_UNITS),
        quantity,
        totalMinor: total,
    })).min(1, 'Agrega al menos un producto.').max(100),
    /** Propuesta de la IA que originó la compra. */
    aiRunId: z.string().uuid().nullable().default(null),
    aiEdited: z.boolean().default(false),
});
export type PurchaseInput = z.infer<typeof purchaseSchema>;

export const documentImageSchema = z.object({
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'Usa una foto JPG, PNG o WebP, o un PDF.'),
    data: z.string().min(100, 'El archivo está vacío.').max(11_000_000, 'El archivo supera los 8 MB.').regex(/^[A-Za-z0-9+/]+={0,2}$/, 'No pudimos leer el archivo.'),
});
export type DocumentImage = z.infer<typeof documentImageSchema>;

export const shoppingDaysSchema = z.coerce.number().int().min(1).max(14).default(7);

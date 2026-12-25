import { z } from 'zod';
import { scheduleSchema } from '../shared/schedule.js';
import { allergensSchema, categoryTranslationsSchema, dietsSchema, productTranslationsSchema } from '../shared/diet.js';

const categoryName = z.string().trim().min(1, 'Escribe el nombre de la categoría.').max(80);
const productName = z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120);
const description = z.string().trim().max(500, 'La descripción admite hasta 500 caracteres.');
const version = z.number().int().positive();
/** URL devuelta por `POST /api/media/upload`; el servicio rechaza URLs ajenas a nuestro storage. */
const imageUrl = z.string().trim().min(1).max(1000);

/** Monto en unidad mínima de la moneda del local (CLP: pesos; USD: centavos). */
export const amountMinorSchema = z.number({ error: 'Indica un precio válido.' })
    .int('El precio debe ser un número entero en la unidad mínima de la moneda.')
    .min(0, 'El precio no puede ser negativo.')
    .max(1_000_000_000, 'El precio es demasiado alto.');

export const createCategorySchema = z.object({ name: categoryName });
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
    expectedVersion: version,
    name: categoryName.optional(),
    position: z.number().int().min(0).max(10_000).optional(),
    translations: categoryTranslationsSchema.optional(),
    /** null = cocina. */
    stationId: z.string().uuid().nullable().optional(),
    /** null = siempre a la vista. */
    schedule: scheduleSchema.nullable().optional(),
}).refine(({ expectedVersion: _, ...value }) => Object.values(value).some((field) => field !== undefined), 'No hay cambios para guardar.');
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const versionOnlySchema = z.object({ expectedVersion: version });
export type VersionOnlyInput = z.infer<typeof versionOnlySchema>;

export const createProductSchema = z.object({
    name: productName,
    description: description.optional().nullable(),
    categoryId: z.string().uuid().optional().nullable(),
    amountMinor: amountMinorSchema,
    imageUrl: imageUrl.optional().nullable(),
    publish: z.boolean().optional().default(false),
    allergens: allergensSchema.optional(),
    diets: dietsSchema.optional(),
    translations: productTranslationsSchema.optional(),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
    expectedVersion: version,
    name: productName.optional(),
    description: description.nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    imageUrl: imageUrl.nullable().optional(),
    allergens: allergensSchema.optional(),
    diets: dietsSchema.optional(),
    translations: productTranslationsSchema.optional(),
}).refine(
    (value) => Object.entries(value).some(([key, field]) => key !== 'expectedVersion' && field !== undefined),
    'No hay cambios para guardar.',
);
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const setOfferSchema = z.object({ amountMinor: amountMinorSchema });
export type SetOfferInput = z.infer<typeof setOfferSchema>;

export const setAvailabilitySchema = z.object({
    available: z.boolean(),
    /** Porciones que quedan; null o ausente = sin contar. */
    remaining: z.number().int().min(0).max(9999).nullable().optional(),
}).transform((input) => ({ available: input.available && input.remaining !== 0, remaining: input.remaining ?? null }));
export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;

const modifierOptionSchema = z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1, 'Escribe el nombre de la opción.').max(80),
    /** Lo que suma la opción al precio, en la unidad mínima de la moneda del local. */
    priceDeltaMinor: amountMinorSchema.default(0),
    /** Otro producto de la carta: arma un combo. */
    productId: z.string().uuid().nullable().optional(),
});

const modifierGroupSchema = z.object({
    id: z.string().uuid().optional(),
    name: z.string().trim().min(1, 'Escribe el nombre del grupo.').max(80),
    minSelect: z.number().int().min(0).max(20).default(0),
    maxSelect: z.number().int().min(1).max(20).default(1),
    options: z.array(modifierOptionSchema).min(1, 'Cada grupo necesita al menos una opción.').max(30),
}).refine((group) => group.minSelect <= group.maxSelect, { message: 'El mínimo no puede superar al máximo.', path: ['minSelect'] })
    .refine((group) => group.minSelect <= group.options.length, { message: 'El mínimo no puede superar la cantidad de opciones.', path: ['minSelect'] });

/** Reemplaza todos los grupos del producto. Los ids enviados se conservan; los omitidos se eliminan. */
export const setModifiersSchema = z.object({
    expectedVersion: version,
    groups: z.array(modifierGroupSchema).max(10, 'Un producto admite hasta 10 grupos de opciones.'),
});
export type SetModifiersInput = z.infer<typeof setModifiersSchema>;

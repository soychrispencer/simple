import { z } from 'zod';

const categoryName = z.string().trim().min(1, 'Escribe el nombre de la categoría.').max(80);
const productName = z.string().trim().min(2, 'El nombre debe tener al menos 2 caracteres.').max(120);
const description = z.string().trim().max(500, 'La descripción admite hasta 500 caracteres.');
const version = z.number().int().positive();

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
}).refine((value) => value.name !== undefined || value.position !== undefined, 'No hay cambios para guardar.');
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const versionOnlySchema = z.object({ expectedVersion: version });
export type VersionOnlyInput = z.infer<typeof versionOnlySchema>;

export const createProductSchema = z.object({
    name: productName,
    description: description.optional().nullable(),
    categoryId: z.string().uuid().optional().nullable(),
    amountMinor: amountMinorSchema,
    publish: z.boolean().optional().default(false),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
    expectedVersion: version,
    name: productName.optional(),
    description: description.nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
}).refine(
    (value) => value.name !== undefined || value.description !== undefined || value.categoryId !== undefined,
    'No hay cambios para guardar.',
);
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const setOfferSchema = z.object({ amountMinor: amountMinorSchema });
export type SetOfferInput = z.infer<typeof setOfferSchema>;

export const setAvailabilitySchema = z.object({ available: z.boolean() });
export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;

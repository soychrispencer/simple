import { z } from 'zod';

const tableName = z.string().trim().min(1, 'Escribe el nombre de la mesa.').max(40, 'Usa hasta 40 caracteres.');
const zone = z.string().trim().max(40, 'Usa hasta 40 caracteres.').nullable().optional()
    .transform((value) => (value ? value : null));
const capacity = z.number().int().min(1, 'Mínimo 1 persona.').max(99, 'Máximo 99 personas.').nullable().optional();
const expectedVersion = z.number().int().positive();

export const createTableSchema = z.object({ name: tableName, zone, capacity });
export type CreateTableInput = z.infer<typeof createTableSchema>;

/** Varias mesas de una vez: "Mesa 1" … "Mesa N", desde un número inicial. */
export const createTablesBatchSchema = z.object({
    prefix: z.string().trim().min(1).max(30).default('Mesa'),
    from: z.number().int().min(1).max(999),
    count: z.number().int().min(1, 'Crea al menos 1 mesa.').max(50, 'Hasta 50 mesas por vez.'),
    zone,
    capacity,
});
export type CreateTablesBatchInput = z.infer<typeof createTablesBatchSchema>;

export const updateTableSchema = z.object({
    expectedVersion,
    name: tableName.optional(),
    zone,
    capacity,
});
export type UpdateTableInput = z.infer<typeof updateTableSchema>;

export const tableVersionSchema = z.object({ expectedVersion });
export type TableVersionInput = z.infer<typeof tableVersionSchema>;

export const orderVersionSchema = z.object({ expectedVersion });
export type OrderVersionInput = z.infer<typeof orderVersionSchema>;

/** `allowUnpaid`: cerrar aunque falte cobrar (solo quien administra el local). */
const allowUnpaid = z.boolean().default(false);
export const closeOrderSchema = z.object({ expectedVersion, allowUnpaid });
export type CloseOrderInput = z.infer<typeof closeOrderSchema>;
export const closeTableSchema = z.object({ allowUnpaid });
export type CloseTableInput = z.infer<typeof closeTableSchema>;

export const cancelOrderSchema = z.object({
    expectedVersion,
    reason: z.string().trim().max(200).nullable().optional().transform((value) => (value ? value : null)),
});
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

/**
 * Pedido desde la mesa. El cliente solo manda qué quiere: producto, opciones,
 * cantidad y notas. Precios y totales los calcula el servidor.
 */
export const placeTableOrderSchema = z.object({
    items: z.array(z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1, 'Cantidad mínima 1.').max(20, 'Hasta 20 por producto.'),
        optionIds: z.array(z.string().uuid()).max(30).default([]),
        note: z.string().trim().max(140, 'La nota admite hasta 140 caracteres.').nullable().optional()
            .transform((value) => (value ? value : null)),
    })).min(1, 'Agrega al menos un producto.').max(30, 'Hasta 30 productos por pedido.'),
    customerName: z.string().trim().max(60).nullable().optional().transform((value) => (value ? value : null)),
    note: z.string().trim().max(280, 'La nota admite hasta 280 caracteres.').nullable().optional()
        .transform((value) => (value ? value : null)),
});
export type PlaceTableOrderInput = z.infer<typeof placeTableOrderSchema>;

/** Pedido con despacho: `quoteId` identifica la cotización que guardó el servidor. */
export const placeDeliveryOrderSchema = placeTableOrderSchema.omit({ customerName: true }).extend({ quoteId: z.string().uuid() });
export type PlaceDeliveryOrderInput = z.infer<typeof placeDeliveryOrderSchema>;

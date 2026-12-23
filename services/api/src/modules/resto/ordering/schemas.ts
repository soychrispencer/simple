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

const cells = z.number().int().min(3).max(12);
const place = z.object({ id: z.string().uuid(), x: z.number().int().min(0), y: z.number().int().min(0), w: cells, h: cells, shape: z.enum(['square', 'round']) })
    .refine((table) => table.x + table.w <= 24 && table.y + table.h <= 60, 'La mesa queda fuera del plano.');
export const arrangeTablesSchema = z.object({
    tables: z.array(place).min(1).max(300).refine((tables) => new Set(tables.map((table) => table.id)).size === tables.length, 'Hay una mesa repetida.'),
});
export type ArrangeTablesInput = z.infer<typeof arrangeTablesSchema>;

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
    couponCode: z.string().trim().toUpperCase().max(20).nullable().optional().transform((value) => (value ? value : null)),
    note: z.string().trim().max(280, 'La nota admite hasta 280 caracteres.').nullable().optional()
        .transform((value) => (value ? value : null)),
    /** Lo que vio sumar el cliente. No se cobra: si hoy vale más, se le avisa antes de tomar el pedido. */
    expectedSubtotalMinor: z.number().int().min(0).optional(),
});
export type PlaceTableOrderInput = z.infer<typeof placeTableOrderSchema>;

/** Pedido que toma el equipo: en una mesa, para comer en el local o para llevar. */
export const MAX_COURSES = 4;
export const placeStaffOrderSchema = placeTableOrderSchema.extend({
    /** Tiempo de cada línea, en el mismo orden que `items`. Sin esto, todo sale junto. */
    courses: z.array(z.number().int().min(1).max(MAX_COURSES)).max(30).optional(),
    channel: z.enum(['table', 'counter', 'takeaway']),
    tableId: z.string().uuid().nullable().optional().transform((value) => value ?? null),
}).refine((value) => (value.channel === 'table') === (value.tableId !== null), { path: ['tableId'], message: 'Elige la mesa.' })
    .refine((value) => !value.courses || (value.channel === 'table' && value.courses.length === value.items.length), { path: ['courses'], message: 'Los tiempos son para pedidos en mesa.' });
export type PlaceStaffOrderInput = z.infer<typeof placeStaffOrderSchema>;

/** Rebaja sobre los productos de una cuenta. `percent` 100 es una cortesía. */
export const discountOrdersSchema = z.object({
    orderIds: z.array(z.string().uuid()).min(1, 'Elige al menos un pedido.').max(50).transform((ids) => [...new Set(ids)].sort()),
    kind: z.enum(['percent', 'amount', 'none']),
    value: z.number().int('Usa un número entero.').min(0).max(2_000_000_000).default(0),
    reason: z.string().trim().max(120, 'Usa hasta 120 caracteres.').default(''),
}).superRefine((input, ctx) => {
    if (input.kind === 'none') return;
    if (input.value < 1) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Escribe cuánto descontar.' });
    if (input.kind === 'percent' && input.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Usa un porcentaje entre 1 y 100.' });
    if (!input.reason) ctx.addIssue({ code: 'custom', path: ['reason'], message: 'Escribe el motivo.' });
});
export type DiscountOrdersInput = z.infer<typeof discountOrdersSchema>;

export const prepSchema = z.object({
    /** null = todas las estaciones. */
    station: z.union([z.literal('main'), z.string().uuid()]).nullable().default(null),
    itemIds: z.array(z.string().uuid()).min(1).max(60).nullable().default(null),
    step: z.enum(['start', 'ready', 'undo']),
});
export type PrepInput = z.infer<typeof prepSchema>;

export const moveTableSchema = z.object({ targetTableId: z.string().uuid() });
export type MoveTableInput = z.infer<typeof moveTableSchema>;

/** Pedido con despacho: `quoteId` identifica la cotización que guardó el servidor. */
export const placeDeliveryOrderSchema = placeTableOrderSchema.omit({ customerName: true }).extend({ quoteId: z.string().uuid() });
export type PlaceDeliveryOrderInput = z.infer<typeof placeDeliveryOrderSchema>;

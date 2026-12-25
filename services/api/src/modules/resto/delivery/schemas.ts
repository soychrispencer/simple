import { z } from 'zod';

const optionalText = (max: number, message: string) => z.string().trim().max(max, message).nullable().optional().transform((value) => (value ? value : null));

/** Punto donde el repartidor recoge. El país es el del local. */
export const deliveryPickupSchema = z.object({
    street: z.string().trim().min(4, 'Escribe la calle y el número.').max(160),
    city: z.string().trim().min(2, 'Escribe la comuna o ciudad.').max(80),
    state: z.string().trim().min(2, 'Escribe la región o provincia.').max(80),
    zip: optionalText(12, 'Hasta 12 caracteres.'),
    phone: z.string().trim().min(6, 'Escribe un teléfono completo.').max(30),
    notes: optionalText(280, 'Hasta 280 caracteres.'),
});
export type DeliveryPickupInput = z.infer<typeof deliveryPickupSchema>;

export const connectUberDirectSchema = z.object({
    customerId: z.string().trim().min(4, 'Pega el Customer ID.').max(80).regex(/^[A-Za-z0-9_-]+$/, 'El Customer ID solo lleva letras, números y guiones.'),
    clientId: z.string().trim().min(8, 'Pega el Client ID.').max(120),
    clientSecret: z.string().trim().min(8, 'Pega el Client Secret.').max(400),
    webhookSigningKey: optionalText(400, 'Clave demasiado larga.'),
    testMode: z.boolean().default(false),
});
export type ConnectUberDirectInput = z.infer<typeof connectUberDirectSchema>;

/** La clave existe recién cuando el webhook ya está creado en Uber: se agrega después de conectar. */
export const webhookKeySchema = z.object({
    webhookSigningKey: z.string().trim().min(8, 'Pega la clave de firma.').max(400),
});

export const deliveryQuoteSchema = z.object({
    name: z.string().trim().min(2, 'Escribe tu nombre.').max(60),
    phone: z.string().trim().min(6, 'Escribe tu teléfono.').max(30),
    street: z.string().trim().min(4, 'Escribe la calle y el número.').max(160).regex(/\d/, 'Falta el número de la dirección.'),
    unit: optionalText(60, 'Hasta 60 caracteres.'),
    city: z.string().trim().min(2, 'Escribe la comuna o ciudad.').max(80),
    notes: optionalText(280, 'Hasta 280 caracteres.'),
});
export type DeliveryQuoteInput = z.infer<typeof deliveryQuoteSchema>;

export const requestDeliverySchema = z.object({
    /** Costo de Uber que el equipo aceptó, si subió respecto de lo que pagó el cliente. */
    acceptFeeMinor: z.number().int().min(0).nullable().optional().transform((value) => value ?? null),
    allowUnpaid: z.boolean().default(false),
});
export type RequestDeliveryInput = z.infer<typeof requestDeliverySchema>;

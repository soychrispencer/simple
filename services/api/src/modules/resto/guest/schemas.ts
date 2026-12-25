import { z } from 'zod';
import { paymentLinkSchema } from '../settlement/schemas.js';
import { placeTableOrderSchema } from '../ordering/schemas.js';

export const tableCallSchema = z.object({ kind: z.enum(['waiter', 'bill']) });
export type TableCallInput = z.infer<typeof tableCallSchema>;

/** Qué pedidos se pagan lo decide el servidor: el navegador solo dice cómo dividir y la propina. */
export const guestPaymentSchema = paymentLinkSchema.omit({ orderIds: true }).extend({
    /** Identificador al azar del teléfono: reemplaza su propio enlace, nunca el de otra persona. */
    guestKey: z.string().regex(/^[A-Za-z0-9_-]{16,40}$/, 'Recarga la página e inténtalo de nuevo.'),
});
export type GuestPaymentInput = z.infer<typeof guestPaymentSchema>;

export const placePickupOrderSchema = placeTableOrderSchema.omit({ customerName: true }).extend({
    name: z.string().trim().min(2, 'Escribe tu nombre.').max(60),
    phone: z.string().trim().min(6, 'Escribe tu teléfono.').max(30),
    /** null = lo antes posible. */
    scheduledFor: z.iso.datetime({ offset: true }).nullable().optional().transform((value) => (value ? new Date(value) : null)),
});
export type PlacePickupOrderInput = z.infer<typeof placePickupOrderSchema>;

export const pushDeviceSchema = z.object({
    endpoint: z.url({ protocol: /^https$/ }).max(1000),
    keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
});
export const pushEndpointSchema = z.object({ endpoint: z.string().max(1000) });

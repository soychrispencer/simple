import { z } from 'zod';
import { RESTO_PAYMENT_METHODS } from '../../../db/schema/resto.js';

const autoMethods = z.array(z.enum(RESTO_PAYMENT_METHODS)).transform((values) => RESTO_PAYMENT_METHODS.filter((method) => values.includes(method)));

export const connectFiscalSchema = z.object({
    apiKey: z.string().trim().min(16, 'Revisa la llave: parece incompleta.').max(200),
    testMode: z.boolean(),
});
export type ConnectFiscalInput = z.infer<typeof connectFiscalSchema>;

export const fiscalSettingsSchema = z.object({ autoMethods });
export const fiscalRetrySchema = z.object({
    /** Alguien revisó en el proveedor que el documento no existe. */
    confirmedNotIssued: z.boolean().default(false),
});
export const receiptEmailSchema = z.object({ email: z.string().trim().toLowerCase().email('Revisa el correo.').max(160) });

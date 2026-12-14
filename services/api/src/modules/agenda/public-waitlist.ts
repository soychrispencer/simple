import { z } from 'zod';

/** Tope de personas esperando por profesional: el formulario es público. */
export const MAX_PUBLIC_WAITLIST = 200;

/** Datos mínimos a propósito: no se pide el motivo de consulta. */
export const publicWaitlistSchema = z.object({
    clientName: z.string().trim().min(2).max(160),
    clientPhone: z.string().trim().max(30).refine((value) => value.replace(/\D/g, '').length >= 8),
    serviceId: z.string().uuid().nullish(),
    preferredTime: z.enum(['any', 'morning', 'afternoon', 'evening']).default('any'),
});

/** Para no anotar dos veces a la misma persona. */
export const samePhone = (a: string | null, b: string) => (a ?? '').replace(/\D/g, '').slice(-8) === b.replace(/\D/g, '').slice(-8);

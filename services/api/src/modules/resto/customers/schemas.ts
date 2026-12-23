import { z } from 'zod';
import { RESTO_CAMPAIGN_SEGMENTS } from '../../../db/schema/resto.js';

const text = (max: number) => z.string().trim().max(max, `Usa hasta ${max} caracteres.`).nullable().optional().transform((value) => value || null);
const name = z.string().trim().min(2, 'Escribe el nombre.').max(80, 'Usa hasta 80 caracteres.');
const phone = z.string().trim().min(6, 'Escribe el teléfono.').max(30);
const email = z.union([z.literal(''), z.email('Revisa el correo.').max(160)]).nullable().optional().transform((value) => value || null);
const amount = z.number().int('Usa un monto entero.').min(1, 'Escribe un monto mayor que cero.').max(100_000_000, 'El monto es demasiado alto.');
const day = z.iso.date('Usa una fecha válida.');

export const saveCustomerSchema = z.object({
    name, phone, email, notes: text(500),
    marketing: z.boolean().default(false),
    /** La persona aceptó que el local guarde sus datos. */
    consent: z.literal(true, { error: 'Pide permiso al cliente antes de guardar sus datos.' }),
});
export type SaveCustomerInput = z.infer<typeof saveCustomerSchema>;
export const updateCustomerSchema = saveCustomerSchema.omit({ consent: true });
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export const joinSchema = z.object({ name, phone, email, marketing: z.boolean().default(false), consent: z.literal(true, { error: 'Marca la casilla para continuar.' }) });
export type JoinInput = z.infer<typeof joinSchema>;
export const adjustPointsSchema = z.object({ points: z.number().int().min(-100_000).max(100_000).refine((value) => value !== 0, 'Escribe cuánto sumar o restar.'), reason: z.string().trim().min(2, 'Escribe el motivo.').max(120) });
export const orderCustomerSchema = z.object({ customerId: z.uuid().nullable() });
export const couponCodeSchema = z.object({ code: z.string().trim().min(1, 'Escribe el código.').max(20) });
export const customerSearchSchema = z.object({ q: z.string().trim().max(80).default(''), sort: z.enum(['recent', 'spent', 'visits']).default('recent') });

export const createCouponSchema = z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Usa entre 3 y 20 letras o números, sin espacios.'),
    kind: z.enum(['percent', 'amount']),
    value: amount,
    minSubtotalMinor: z.number().int().min(0).max(100_000_000).default(0),
    startsOn: day.nullable().default(null),
    endsOn: day.nullable().default(null),
    maxUses: z.number().int().min(1, 'Mínimo 1 uso.').max(1_000_000).nullable().default(null),
}).superRefine((input, ctx) => {
    if (input.kind === 'percent' && input.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Usa un porcentaje entre 1 y 100.' });
    if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Debe terminar después de empezar.' });
});
export type CreateCouponInput = z.infer<typeof createCouponSchema>;
export const couponActiveSchema = z.object({ active: z.boolean() });

const campaignText = {
    subject: z.string().trim().min(3, 'Escribe el asunto.').max(90, 'Usa hasta 90 caracteres.').regex(/^[^\r\n]*$/, 'Escribe el asunto en una línea.'),
    body: z.string().trim().min(10, 'Escribe el mensaje.').max(1500, 'Usa hasta 1.500 caracteres.'),
    couponId: z.uuid().nullable().default(null),
};
export const campaignTestSchema = z.object(campaignText);
export type CampaignTestInput = z.infer<typeof campaignTestSchema>;
export const createCampaignSchema = z.object({
    ...campaignText,
    segment: z.enum(RESTO_CAMPAIGN_SEGMENTS),
    /** Hora del local, sin zona: `2026-12-24T19:00`. null = ahora. */
    sendAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Revisa la fecha.').nullable().default(null),
});
export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;

export const issueGiftCardSchema = z.object({ amountMinor: amount, saleMethod: z.enum(['cash', 'card_manual', 'other']), recipientName: text(80), message: text(200) });
export type IssueGiftCardInput = z.infer<typeof issueGiftCardSchema>;
export const giftCardLookupSchema = z.object({ code: z.string().trim().min(4).max(30) });

const party = z.number().int().min(1, 'Mínimo 1 persona.').max(99, 'Máximo 99 personas.');
const startsAt = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
export const slotsQuerySchema = z.object({ date: day, party: z.coerce.number().int().min(1).max(99) });
export const publicBookingSchema = z.object({ name, phone, email, partySize: party, startsAt, note: text(280), consent: z.boolean().default(false), marketing: z.boolean().default(false) });
export type PublicBookingInput = z.infer<typeof publicBookingSchema>;
export const waitlistSchema = z.object({ name, phone, partySize: party, note: text(280) });
export type WaitlistInput = z.infer<typeof waitlistSchema>;
export const staffReservationSchema = z.object({
    kind: z.enum(['booking', 'waitlist']), name, phone, email, partySize: party, note: text(280),
    /** null = ahora (lista de espera). */
    startsAt: startsAt.nullable().default(null),
    tableId: z.uuid().nullable().default(null),
}).refine((input) => input.kind === 'waitlist' || input.startsAt !== null, { path: ['startsAt'], message: 'Elige la hora.' });
export type StaffReservationInput = z.infer<typeof staffReservationSchema>;
export const updateReservationSchema = z.object({ name: name.optional(), partySize: party.optional(), startsAt: startsAt.optional(), tableId: z.uuid().nullable().optional(), note: z.string().trim().max(280).nullable().optional() });
export type UpdateReservationInput = z.infer<typeof updateReservationSchema>;
export const reservationStatusSchema = z.object({ status: z.enum(['confirmed', 'seated', 'completed', 'cancelled', 'no_show']), tableId: z.uuid().nullable().optional() });
export type ReservationStatusInput = z.infer<typeof reservationStatusSchema>;

export const feedbackInputSchema = z.object({ rating: z.number().int().min(1).max(5), comment: text(1000) });
export type FeedbackInput = z.infer<typeof feedbackInputSchema>;

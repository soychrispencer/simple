import { z } from 'zod';

const amount = z.number().int('Usa un monto entero.').min(1, 'Escribe un monto mayor que cero.').max(100_000_000);

export const loyaltySchema = z.object({
    enabled: z.boolean(),
    /** `points`: un punto por cada `earnMinor` gastado · `visits`: una visita por día con compra. */
    kind: z.enum(['points', 'visits']),
    earnMinor: amount,
    /** Puntos o visitas para el premio, y cuánto descuenta. */
    goal: z.number().int().min(2, 'Mínimo 2.').max(100_000),
    rewardMinor: amount,
});
export type LoyaltySettings = z.infer<typeof loyaltySchema>;
export const LOYALTY_DEFAULT: LoyaltySettings = { enabled: false, kind: 'visits', earnMinor: 1_000, goal: 10, rewardMinor: 5_000 };

export const reservationsSchema = z.object({
    enabled: z.boolean(),
    /** Confirma sola si hay cupo; si no, la confirma el equipo. */
    autoConfirm: z.boolean(),
    /** Personas con reserva que caben a la vez. */
    maxCovers: z.number().int().min(1, 'Mínimo 1 persona.').max(1000),
    maxParty: z.number().int().min(1, 'Mínimo 1 persona.').max(50, 'Máximo 50 personas.'),
    durationMinutes: z.number().int().min(30, 'Mínimo 30 minutos.').max(360, 'Máximo 6 horas.'),
    noticeMinutes: z.number().int().min(0).max(2880, 'Máximo 48 horas.'),
    daysAhead: z.number().int().min(1).max(90, 'Máximo 90 días.'),
    /** Anotarse en la lista de espera desde la puerta. */
    waitlist: z.boolean(),
});
export type ReservationSettings = z.infer<typeof reservationsSchema>;
export const RESERVATIONS_DEFAULT: ReservationSettings = { enabled: false, autoConfirm: true, maxCovers: 20, maxParty: 8, durationMinutes: 90, noticeMinutes: 60, daysAhead: 30, waitlist: false };

export const feedbackSchema = z.object({
    enabled: z.boolean(),
    /** Se ofrece a todos por igual, sin importar la nota: filtrar reseñas va contra las reglas de Google. */
    googleUrl: z.url({ protocol: /^https$/, error: 'Pega el enlace completo, con https://' }).max(500).nullable(),
});
export type FeedbackSettings = z.infer<typeof feedbackSchema>;
export const FEEDBACK_DEFAULT: FeedbackSettings = { enabled: false, googleUrl: null };

export const whatsappSchema = z.object({
    /** Apagado, los mensajes llegan a la bandeja y responde una persona. */
    assistant: z.boolean(),
    orders: z.boolean(),
    bookings: z.boolean(),
    /** Lo que el asistente debe saber y no está en la carta: estacionamiento, mascotas, medios de pago. */
    knowledge: z.string().trim().max(2000, 'Usa hasta 2.000 caracteres.'),
});
export const WHATSAPP_DEFAULT = { assistant: true, orders: true, bookings: true, knowledge: '' };

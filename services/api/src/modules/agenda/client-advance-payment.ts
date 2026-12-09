import { and, eq, or, sql } from 'drizzle-orm';
import { agendaClients } from '../../db/schema.js';

/**
 * Pago anticipado por paciente. 'required' = siempre pedirle pago al reservar; 'exempt' = no pedirle;
 * null = regla general del profesional. Un paciente nuevo (sin ficha) siempre usa la regla general.
 */
export type AgendaClientAdvancePayment = 'required' | 'exempt' | null;

export function parseClientAdvancePayment(value: unknown): AgendaClientAdvancePayment | undefined {
    if (value === null || value === '' || value === 'default') return null;
    if (value === 'required' || value === 'exempt') return value;
    return undefined;
}

function normalizeEmail(value: string | null | undefined): string {
    return (value ?? '').trim().toLowerCase();
}

/** Últimos 9 dígitos: compara +56 9 1234 5678 con 912345678. */
export function phoneKey(value: string | null | undefined): string {
    const digits = (value ?? '').replace(/\D/g, '');
    return digits.length >= 8 ? digits.slice(-9) : '';
}

type ClientMatch = { email: string | null; phone: string | null; advancePayment: string | null };

/**
 * Decide si se pide pago anticipado a quien reserva.
 * - «Siempre pedir» basta con que coincida el correo o el teléfono (es más estricto).
 * - «No pedir» exige que correo y teléfono sean de la misma ficha, para que nadie
 *   se salte el pago escribiendo el correo de otro paciente.
 */
export function resolveClientAdvancePayment(
    profileRequiresAdvance: boolean,
    matches: ClientMatch[],
    booking: { email: string | null; phone: string | null },
): boolean {
    const email = normalizeEmail(booking.email);
    const phone = phoneKey(booking.phone);
    if (matches.some((client) => client.advancePayment === 'required')) return true;
    const exempt = matches.some((client) => client.advancePayment === 'exempt'
        && email !== '' && normalizeEmail(client.email) === email
        && phone !== '' && phoneKey(client.phone) === phone);
    if (exempt) return false;
    return profileRequiresAdvance;
}

/** Fichas del profesional que coinciden por correo o teléfono con quien reserva. */
export async function findClientAdvancePaymentMatches(
    db: any,
    professionalId: string,
    booking: { email: string | null; phone: string | null },
): Promise<ClientMatch[]> {
    const email = normalizeEmail(booking.email);
    const phone = phoneKey(booking.phone);
    const conditions = [
        ...(email ? [sql`lower(${agendaClients.email}) = ${email}`] : []),
        ...(phone ? [sql`right(regexp_replace(coalesce(${agendaClients.phone}, ''), '\\D', '', 'g'), 9) = ${phone}`] : []),
    ];
    if (conditions.length === 0) return [];
    return db.select({
        email: agendaClients.email,
        phone: agendaClients.phone,
        advancePayment: agendaClients.advancePayment,
    }).from(agendaClients).where(and(
        eq(agendaClients.professionalId, professionalId),
        sql`${agendaClients.advancePayment} is not null`,
        conditions.length === 1 ? conditions[0] : or(...conditions),
    )).limit(10);
}

export async function clientRequiresAdvancePayment(
    db: any,
    profile: { id: string; requiresAdvancePayment: boolean | null },
    booking: { email: string | null; phone: string | null },
): Promise<boolean> {
    const matches = await findClientAdvancePaymentMatches(db, profile.id, booking);
    return resolveClientAdvancePayment(Boolean(profile.requiresAdvancePayment), matches, booking);
}

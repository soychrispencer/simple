import { and, eq, inArray, isNotNull, lte } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaClientPacks, agendaPayments } from '../../db/schema.js';

/** Cuántos meses atrasados se ponen al día de una vez (si nadie abrió el panel en meses). */
const MAX_CATCH_UP_PERIODS = 3;

/** Mismo día del mes siguiente; si no existe (31 → febrero) usa el último día de ese mes. */
export function addOneMonth(date: Date): Date {
    const next = new Date(date.getTime());
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
    return next;
}

export function membershipPeriodLabel(start: Date, timeZone = 'America/Santiago'): string {
    return new Intl.DateTimeFormat('es-CL', { month: 'long', year: 'numeric', timeZone }).format(start);
}

/**
 * Renovaciones pendientes hasta `now`: devuelve los periodos que empiezan
 * (cada uno deja un cobro) y la próxima fecha de renovación.
 */
export function pendingMembershipPeriods(renewsAt: Date, now: Date): { periods: Date[]; nextRenewsAt: Date } {
    const periods: Date[] = [];
    let cursor = renewsAt;
    while (cursor <= now) {
        periods.push(cursor);
        cursor = addOneMonth(cursor);
    }
    return { periods: periods.slice(-MAX_CATCH_UP_PERIODS), nextRenewsAt: cursor };
}

/**
 * Renueva las membresías vencidas: el saldo vuelve a las sesiones del mes y
 * queda el cobro del mes en «Por cobrar». Idempotente: cada fila se actualiza
 * solo si `renews_at` sigue vencido (otra pasada no la renovó antes).
 */
export async function renewDueMemberships(now = new Date(), professionalId?: string): Promise<number> {
    const conditions = [
        eq(agendaClientPacks.kind, 'membership'),
        inArray(agendaClientPacks.status, ['active', 'completed']),
        isNotNull(agendaClientPacks.renewsAt),
        lte(agendaClientPacks.renewsAt, now),
    ];
    if (professionalId) conditions.push(eq(agendaClientPacks.professionalId, professionalId));
    const due = await db.select().from(agendaClientPacks).where(and(...conditions)).limit(500);
    let renewed = 0;
    for (const membership of due) {
        if (!membership.renewsAt) continue;
        const { periods, nextRenewsAt } = pendingMembershipPeriods(membership.renewsAt, now);
        if (periods.length === 0) continue;
        const done = await db.transaction(async (tx) => {
            const [updated] = await tx.update(agendaClientPacks)
                .set({
                    sessionsUsed: 0,
                    status: 'active',
                    periodStartedAt: periods[periods.length - 1],
                    renewsAt: nextRenewsAt,
                    updatedAt: now,
                })
                // Si otra pasada ya la renovó, renews_at quedó en el futuro y no se cobra dos veces.
                .where(and(
                    eq(agendaClientPacks.id, membership.id),
                    inArray(agendaClientPacks.status, ['active', 'completed']),
                    lte(agendaClientPacks.renewsAt, now),
                ))
                .returning({ id: agendaClientPacks.id });
            if (!updated) return false;
            const amount = membership.monthlyPrice ?? membership.pricePaid;
            if (amount && Number(amount) > 0) {
                await tx.insert(agendaPayments).values(periods.map((start) => ({
                    professionalId: membership.professionalId,
                    clientId: membership.clientId,
                    amount: String(amount),
                    currency: membership.currency,
                    status: 'pending',
                    notes: `${/^membres[ií]a\b/i.test(membership.name) ? membership.name : `Membresía ${membership.name}`} · ${membershipPeriodLabel(start)}`,
                })));
            }
            return true;
        });
        if (done) renewed += 1;
    }
    return renewed;
}

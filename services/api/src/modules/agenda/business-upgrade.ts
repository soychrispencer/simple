import { and, eq, sql } from 'drizzle-orm';
import { addChileVat, AGENDA_PRICING, calculateAgendaTeamsMonthlyNetClp } from '@simple/utils';
import { db } from '../../db/index.js';
import { accounts, agendaProfessionalProfiles, subscriptionPlans, subscriptions } from '../../db/schema.js';
import { updatePreapprovalRecurringAmount } from '../mercadopago/service.js';
import type { DbSubscriptionRow } from '../subscriptions/persist-db.js';
import {
    AGENDA_RENEWAL_CANCELLED_STATUS,
    isLiveMercadoPagoSubscription,
    resolvePaidPeriodEnd,
} from './admin-plan-rules.js';

/** Cobro mensual con IVA del plan Negocios según cuántas agendas tiene el centro. */
export function agendaBusinessMonthlyChargeClp(seats: number): number {
    return addChileVat(calculateAgendaTeamsMonthlyNetClp(Math.max(1, Math.floor(seats))));
}

export type AgendaProToBusinessUpgrade = {
    /** Primer cobro de Negocios: cuando termina lo que ya pagó de Pro (null = se cobra al contratar). */
    firstChargeAt: Date | null;
    /** Cobro de Pro en Mercado Pago que se corta al confirmar Negocios. */
    replacesProviderSubscriptionId: string | null;
};

/**
 * Paso de Pro (o Pro+) a Negocios sin cobro doble:
 * - Pro pagado con Mercado Pago: Negocios parte hoy y su primer cobro llega el día en que se renovaba Pro.
 * - Pro con la renovación ya cortada: igual, hasta la fecha de término de lo pagado.
 * - Pro de regalo: no hay nada pagado, Negocios se cobra al contratar.
 * Devuelve null si la suscripción actual no es un Pro vigente.
 */
export async function planAgendaProToBusinessUpgrade(
    current: DbSubscriptionRow | null,
    now: Date = new Date(),
): Promise<AgendaProToBusinessUpgrade | null> {
    if (!current || current.status !== 'active') return null;
    if (current.planSlug !== 'pro' && current.planSlug !== 'pro_plus') return null;
    if (isLiveMercadoPagoSubscription(current)) {
        const periodEnd = await resolvePaidPeriodEnd(current, current.providerSubscriptionId);
        return {
            firstChargeAt: periodEnd.getTime() > now.getTime() ? periodEnd : null,
            replacesProviderSubscriptionId: current.providerSubscriptionId,
        };
    }
    if (
        current.providerStatus === AGENDA_RENEWAL_CANCELLED_STATUS
        && current.expiresAt
        && current.expiresAt.getTime() > now.getTime()
    ) {
        return { firstChargeAt: current.expiresAt, replacesProviderSubscriptionId: null };
    }
    return { firstChargeAt: null, replacesProviderSubscriptionId: null };
}

/** Cuántas agendas profesionales tiene la cuenta (cupos del plan Negocios). */
export async function countAgendaSeats(accountId: string): Promise<number> {
    const [row] = await db.select({ count: sql<number>`count(*)::int` })
        .from(agendaProfessionalProfiles)
        .where(eq(agendaProfessionalProfiles.accountId, accountId));
    return Number(row?.count ?? 0);
}

/** Suscripción Negocios vigente de la cuenta, con su cobro en Mercado Pago. */
export async function findAccountBusinessSubscription(accountId: string): Promise<{
    id: string;
    providerSubscriptionId: string | null;
    providerStatus: string | null;
    billingCycle: string | null;
} | null> {
    const [row] = await db.select({
        id: subscriptions.id,
        expiresAt: subscriptions.expiresAt,
        providerSubscriptionId: subscriptions.providerSubscriptionId,
        providerStatus: subscriptions.providerStatus,
        billingCycle: subscriptions.billingCycle,
    })
        .from(subscriptions)
        .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
        .where(and(
            eq(subscriptions.accountId, accountId),
            eq(subscriptions.vertical, 'agenda'),
            eq(subscriptions.status, 'active'),
            eq(subscriptionPlans.planId, 'enterprise'),
        ))
        .limit(1);
    if (!row) return null;
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) return null;
    return row;
}

/**
 * Ajusta el cobro mensual de Negocios en Mercado Pago a la cantidad de agendas del centro.
 * Solo aplica a Negocios mensual cobrado por Mercado Pago; un plan activado a mano no se toca.
 */
export async function syncAgendaBusinessCharge(accountId: string): Promise<
    { updated: true; amount: number; seats: number } | { updated: false; reason: string }
> {
    const subscription = await findAccountBusinessSubscription(accountId);
    if (!subscription) return { updated: false, reason: 'sin plan Negocios' };
    const preapprovalId = subscription.providerSubscriptionId;
    if (
        !preapprovalId
        || preapprovalId.startsWith('admin-manual-')
        || preapprovalId.startsWith('cancelled-')
        || preapprovalId.startsWith('dev-')
        || subscription.providerStatus === AGENDA_RENEWAL_CANCELLED_STATUS
    ) {
        return { updated: false, reason: 'no lo cobra Mercado Pago' };
    }
    if (subscription.billingCycle === 'annual') return { updated: false, reason: 'plan anual' };
    const seats = await countAgendaSeats(accountId);
    if (seats <= AGENDA_PRICING.teamsIncludedProfessionals) return { updated: false, reason: 'dentro de los profesionales incluidos' };
    const amount = agendaBusinessMonthlyChargeClp(seats);
    await updatePreapprovalRecurringAmount({ preapprovalId, amount, currencyId: 'CLP' });
    return { updated: true, amount, seats };
}

/**
 * Una agenda queda en pausa cuando pertenece a un centro (cuenta de empresa) que ya no tiene
 * el plan Negocios (lo tuvo y se le terminó) y no es la del dueño. No recibe reservas nuevas; sus datos se conservan
 * y vuelve a funcionar al contratar Negocios otra vez.
 */
export async function isTeamAgendaPaused(profile: { accountId: string | null; userId: string }): Promise<boolean> {
    if (!profile.accountId) return false;
    const [account] = await db.select({ isPersonal: accounts.isPersonal, ownerUserId: accounts.ownerUserId })
        .from(accounts)
        .where(eq(accounts.id, profile.accountId))
        .limit(1);
    if (!account || account.isPersonal || account.ownerUserId === profile.userId) return false;
    if (await findAccountBusinessSubscription(profile.accountId)) return false;
    // Solo se pausa si el centro ya pasó por un plan (p. ej. Negocios que terminó o un Pro después).
    // Los centros antiguos, que nunca tuvieron suscripción, siguen funcionando igual.
    const [previous] = await db.select({ id: subscriptions.id })
        .from(subscriptions)
        .where(and(
            eq(subscriptions.accountId, profile.accountId),
            eq(subscriptions.vertical, 'agenda'),
        ))
        .limit(1);
    return Boolean(previous);
}

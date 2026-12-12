import { and, eq, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { agendaProfessionalProfiles, subscriptions } from '../../db/schema.js';
import { loadCurrentSubscriptionFromDb } from '../subscriptions/persist-db.js';

export const AGENDA_BUSINESS_PLAN_REQUIRED_ERROR =
    'Para trabajar como centro o empresa necesitas el plan Negocios. Contrátalo en Configuración > Plan y facturación y luego vuelve a cambiar el tipo de cuenta.';

export type AgendaBusinessSubscription = { id: string; planSlug: string };

/** Suscripción de SimpleAgenda vigente en la cuenta, si es del plan Negocios. */
export async function findActiveAgendaBusinessSubscription(
    userId: string,
    accountId: string,
): Promise<AgendaBusinessSubscription | null> {
    const subscription = await loadCurrentSubscriptionFromDb(userId, 'agenda', accountId);
    if (!subscription || subscription.status !== 'active' || subscription.planSlug !== 'enterprise') return null;
    if (subscription.expiresAt && subscription.expiresAt.getTime() <= Date.now()) return null;
    return { id: subscription.id, planSlug: subscription.planSlug };
}

/**
 * Al crear el centro, la suscripción Negocios y la agenda del profesional (con sus pacientes,
 * citas, página y pagos) pasan de la cuenta personal a la del centro, en una sola transacción.
 */
export async function moveAgendaToBusinessAccount(input: {
    userId: string;
    subscriptionId: string;
    fromAccountId: string;
    toAccountId: string;
}): Promise<void> {
    const now = new Date();
    await db.transaction(async (tx) => {
        await tx.update(subscriptions)
            .set({ accountId: input.toAccountId, updatedAt: now })
            .where(eq(subscriptions.id, input.subscriptionId));

        // Los pacientes, citas y pagos cuelgan de la agenda: basta con moverla al centro.
        await tx.update(agendaProfessionalProfiles)
            .set({ accountId: input.toAccountId, accountKind: 'company', updatedAt: now })
            .where(and(
                eq(agendaProfessionalProfiles.userId, input.userId),
                or(
                    eq(agendaProfessionalProfiles.accountId, input.fromAccountId),
                    isNull(agendaProfessionalProfiles.accountId),
                ),
            ));
    });
}

export { loadCurrentSubscriptionFromDb };

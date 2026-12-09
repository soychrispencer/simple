import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { subscriptions } from '../../db/schema.js';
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

/** Pasa la suscripción Negocios de la cuenta personal a la cuenta del centro recién creada. */
export async function moveAgendaSubscriptionToAccount(subscriptionId: string, toAccountId: string): Promise<void> {
    await db.update(subscriptions)
        .set({ accountId: toAccountId, updatedAt: new Date() })
        .where(eq(subscriptions.id, subscriptionId));
}

export { loadCurrentSubscriptionFromDb };

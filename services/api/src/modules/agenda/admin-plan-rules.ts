import { logger } from '@simple/logger';
import { isDevMercadoPagoPreapprovalId } from '../mercadopago/checkout-helpers.js';
import { cancelPreapproval, getPreapprovalById } from '../mercadopago/service.js';
import { loadCurrentSubscriptionFromDb, persistUserSubscription, type DbSubscriptionRow } from '../subscriptions/persist-db.js';
import { cancelAgendaProSubscription } from './cancel-subscription.js';

/** Estado que guardamos cuando se corta la renovación pero el período pagado sigue vigente. */
export const AGENDA_RENEWAL_CANCELLED_STATUS = 'renewal_cancelled';

const PAID_PLANS = new Set(['pro', 'pro_plus', 'enterprise']);

/** La suscripción la está cobrando Mercado Pago (no es un regalo ni una renovación ya cortada). */
export function isLiveMercadoPagoSubscription(sub: DbSubscriptionRow | null | undefined): sub is DbSubscriptionRow & { providerSubscriptionId: string } {
    const id = sub?.providerSubscriptionId;
    return Boolean(
        sub
        && sub.status === 'active'
        && PAID_PLANS.has(sub.planSlug)
        && id
        && !id.startsWith('admin-manual-')
        && !id.startsWith('cancelled-')
        && !isDevMercadoPagoPreapprovalId(id),
    );
}

/** Un plan regalado siempre necesita una fecha de término en el futuro. */
export function giftExpiryError(expiresAt: Date | null): string | null {
    if (!expiresAt) return 'Para regalar un plan indica hasta qué fecha dura.';
    if (expiresAt.getTime() <= Date.now()) return 'La fecha de término del regalo debe ser futura.';
    return null;
}

export const LIVE_MP_PLAN_CHANGE_ERROR =
    'Este usuario paga con Mercado Pago. Desde aquí solo puedes cortar su renovación (mantiene lo pagado hasta su fecha); el plan lo cambia el usuario desde su cuenta.';

function formatChileDate(date: Date): string {
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' }).format(date);
}

/** Fin del período ya pagado: lo informa Mercado Pago; si no responde, lo calculamos desde el inicio. */
export async function resolvePaidPeriodEnd(sub: DbSubscriptionRow, preapprovalId: string): Promise<Date> {
    try {
        const preapproval = await getPreapprovalById(preapprovalId);
        const next = preapproval.next_payment_date;
        if (typeof next === 'string') {
            const date = new Date(next);
            if (!Number.isNaN(date.getTime())) return date;
        }
    } catch (error) {
        logger.warn('[agenda] No se pudo leer el próximo cobro en Mercado Pago:', { error: error instanceof Error ? error.message : String(error) });
    }
    const end = new Date(sub.startedAt);
    const months = sub.billingCycle === 'annual' ? 12 : 1;
    while (end.getTime() <= Date.now()) end.setMonth(end.getMonth() + months);
    return end;
}

/**
 * Quitar un plan desde SimpleAdmin.
 * - Si paga con Mercado Pago: corta la renovación y deja el plan hasta el fin del período pagado.
 * - Si es un regalo (o ya no renueva): pasa a Gratis de inmediato.
 */
export async function endAgendaPlanFromAdmin(
    userId: string,
    accountId: string,
    isPersonalAccount: boolean,
    actingUserId?: string,
): Promise<
    | { ok: true; message: string; keepsUntil: Date | null }
    | { ok: false; error: string; status: number }
> {
    const sub = await loadCurrentSubscriptionFromDb(userId, 'agenda', accountId);
    if (
        sub?.providerStatus === AGENDA_RENEWAL_CANCELLED_STATUS
        && sub.expiresAt
        && sub.expiresAt.getTime() > Date.now()
    ) {
        return {
            ok: true,
            keepsUntil: sub.expiresAt,
            message: `La renovación ya estaba cortada. Mantienes tu plan hasta el ${formatChileDate(sub.expiresAt)}.`,
        };
    }
    if (!isLiveMercadoPagoSubscription(sub)) {
        const result = await cancelAgendaProSubscription(userId, accountId, isPersonalAccount, undefined, actingUserId);
        return result.ok ? { ok: true, message: 'Plan quitado. La cuenta pasó a Gratis.', keepsUntil: null } : result;
    }

    const preapprovalId = sub.providerSubscriptionId as string;
    const periodEnd = await resolvePaidPeriodEnd(sub, preapprovalId);
    if (periodEnd.getTime() <= Date.now()) {
        const result = await cancelAgendaProSubscription(userId, accountId, isPersonalAccount, undefined, actingUserId);
        return result.ok ? { ok: true, message: 'Renovación cortada. Su período ya había terminado, así que pasó a Gratis.', keepsUntil: null } : result;
    }

    try {
        await cancelPreapproval(preapprovalId);
    } catch (error) {
        logger.warn('[agenda] MP cancel preapproval (admin):', { error: error instanceof Error ? error.message : String(error) });
        return { ok: false, error: 'No pudimos cortar la renovación en Mercado Pago. Intenta de nuevo.', status: 502 };
    }

    // Guardamos un identificador distinto para que el aviso de cancelación de Mercado Pago
    // no le quite el plan antes de tiempo; el cron lo baja a Gratis al llegar la fecha.
    const persisted = await persistUserSubscription({
        userId,
        accountId: sub.accountId,
        vertical: 'agenda',
        planSlug: sub.planSlug as 'pro' | 'pro_plus' | 'enterprise',
        billingCycle: sub.billingCycle,
        providerSubscriptionId: `cancelled-renewal-${preapprovalId}`,
        providerStatus: AGENDA_RENEWAL_CANCELLED_STATUS,
        status: 'active',
        subscriptionStartedAt: sub.startedAt,
        expiresAt: periodEnd,
        expectedProviderSubscriptionId: preapprovalId,
    });
    if (!persisted.applied) {
        return { ok: false, error: 'La suscripción cambió mientras la editabas. Actualiza el panel y revisa su estado.', status: 409 };
    }

    return {
        ok: true,
        keepsUntil: periodEnd,
        message: `Renovación cortada en Mercado Pago. Mantiene su plan hasta el ${formatChileDate(periodEnd)} y después pasa a Gratis.`,
    };
}

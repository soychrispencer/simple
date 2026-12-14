import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { metaAdCampaigns, metaAdCredits, users } from '../../db/schema.js';
import { getReservedMetaAdCredit } from './service.js';

/** Saldo, pagos y reembolsos de publicidad. El dinero se devuelve a mano; aquí solo se registra. */

const REFUND_REQUESTED = 'refund_requested';
const REFUNDED = 'refunded';

type Movement = { userId: string; reason: string; createdAt: Date };

/** Hay una solicitud pendiente si se pidió después de la última devolución registrada. */
export function pendingRefundSince(movements: Array<Pick<Movement, 'reason' | 'createdAt'>>): Date | null {
    let requested: Date | null = null;
    let refunded: Date | null = null;
    for (const item of movements) {
        if (item.reason === REFUND_REQUESTED && (!requested || item.createdAt > requested)) requested = item.createdAt;
        if (item.reason === REFUNDED && (!refunded || item.createdAt > refunded)) refunded = item.createdAt;
    }
    if (!requested) return null;
    return !refunded || requested > refunded ? requested : null;
}

export async function getMetaAdBilling(userId: string, vertical: string) {
    const movements = await db.select({
        id: metaAdCredits.id,
        amountClp: metaAdCredits.amountClp,
        reason: metaAdCredits.reason,
        createdAt: metaAdCredits.createdAt,
        campaignHeadline: metaAdCampaigns.headline,
    })
        .from(metaAdCredits)
        .leftJoin(metaAdCampaigns, eq(metaAdCampaigns.id, metaAdCredits.campaignId))
        .where(eq(metaAdCredits.userId, userId))
        .orderBy(desc(metaAdCredits.createdAt));
    const payments = await db.select().from(metaAdCampaigns)
        .where(and(eq(metaAdCampaigns.userId, userId), eq(metaAdCampaigns.vertical, vertical), eq(metaAdCampaigns.paymentStatus, 'paid')))
        .orderBy(desc(metaAdCampaigns.paidAt))
        .limit(100);
    return {
        balanceClp: Math.max(0, movements.reduce((sum, item) => sum + item.amountClp, 0)),
        refundRequestedAt: pendingRefundSince(movements)?.toISOString() ?? null,
        movements: movements.slice(0, 100).map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
        payments: payments.map((row) => ({
            campaignId: row.id,
            headline: row.headline,
            channels: row.channels ?? ['meta'],
            paidAt: (row.paidAt ?? row.createdAt).toISOString(),
            budgetClp: row.budgetClp,
            feeClp: row.feeClp,
            vatClp: row.vatClp,
            chargeClp: row.chargeClp,
            creditAppliedClp: row.creditAppliedClp,
            paidClp: row.chargeClp - row.creditAppliedClp,
        })),
    };
}

/** Descarta una campaña que nunca se pagó. */
export async function discardUnpaidMetaAdCampaign(id: string, scope: { vertical: string; targetId: string }): Promise<boolean> {
    const rows = await db.update(metaAdCampaigns)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(and(
            eq(metaAdCampaigns.id, id),
            eq(metaAdCampaigns.vertical, scope.vertical),
            eq(metaAdCampaigns.targetId, scope.targetId),
            eq(metaAdCampaigns.paymentStatus, 'unpaid'),
            inArray(metaAdCampaigns.status, ['draft', 'pending_payment']),
        ))
        .returning({ id: metaAdCampaigns.id });
    return rows.length > 0;
}

/** Bloquea por usuario para que un doble clic no pida ni descuente dos veces. */
async function withCreditLock<T>(userId: string, work: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], balance: number, pending: Date | null) => Promise<T>): Promise<T> {
    return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`meta-ad-credit:${userId}`}))`);
        const rows = await tx.select({ amountClp: metaAdCredits.amountClp, reason: metaAdCredits.reason, createdAt: metaAdCredits.createdAt })
            .from(metaAdCredits)
            .where(eq(metaAdCredits.userId, userId));
        return work(tx, Math.max(0, rows.reduce((sum, item) => sum + item.amountClp, 0)), pendingRefundSince(rows));
    });
}

export async function requestMetaAdRefund(userId: string): Promise<{ ok: true; amountClp: number } | { ok: false; error: string }> {
    return withCreditLock(userId, async (tx, balance, pending) => {
        if (balance <= 0) return { ok: false as const, error: 'No tienes saldo a favor.' };
        if (pending) return { ok: false as const, error: 'Ya pediste el reembolso. Te escribiremos pronto.' };
        if (await getReservedMetaAdCredit(userId) > 0) return { ok: false as const, error: 'Parte de tu saldo está en una campaña pendiente de pago. Págala o descártala primero.' };
        await tx.insert(metaAdCredits).values({ userId, amountClp: 0, reason: REFUND_REQUESTED, note: `Reembolso solicitado: ${balance}` });
        return { ok: true as const, amountClp: balance };
    });
}

/** El operador ya devolvió el dinero en Mercado Pago: el saldo queda en cero. */
export async function recordMetaAdRefund(userId: string): Promise<{ ok: true; amountClp: number } | { ok: false; error: string }> {
    return withCreditLock(userId, async (tx, balance) => {
        if (balance <= 0) return { ok: false as const, error: 'Este usuario no tiene saldo a favor.' };
        if (await getReservedMetaAdCredit(userId) > 0) return { ok: false as const, error: 'Tiene saldo en una campaña pendiente de pago. Debe pagarla o descartarla antes.' };
        await tx.insert(metaAdCredits).values({ userId, amountClp: -balance, reason: REFUNDED, note: 'Reembolso devuelto' });
        return { ok: true as const, amountClp: balance };
    });
}

/** Usuarios con saldo, con quienes pidieron reembolso primero. */
export async function listMetaAdBalancesForAdmin() {
    const rows = await db.select({
        userId: metaAdCredits.userId,
        amountClp: metaAdCredits.amountClp,
        reason: metaAdCredits.reason,
        createdAt: metaAdCredits.createdAt,
        email: users.email,
        name: users.name,
    })
        .from(metaAdCredits)
        .innerJoin(users, eq(users.id, metaAdCredits.userId));
    const byUser = new Map<string, typeof rows>();
    for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);
    return [...byUser.entries()]
        .map(([userId, list]) => ({
            userId,
            email: list[0]!.email,
            name: list[0]!.name,
            balanceClp: list.reduce((sum, item) => sum + item.amountClp, 0),
            refundRequestedAt: pendingRefundSince(list)?.toISOString() ?? null,
        }))
        .filter((item) => item.balanceClp > 0)
        .sort((a, b) => Number(Boolean(b.refundRequestedAt)) - Number(Boolean(a.refundRequestedAt)) || b.balanceClp - a.balanceClp);
}

export async function listSuperadminEmails(): Promise<string[]> {
    const rows = await db.select({ email: users.email }).from(users).where(eq(users.role, 'superadmin'));
    return rows.map((row) => row.email).filter(Boolean);
}

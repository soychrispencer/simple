import { and, eq, sql } from 'drizzle-orm';
import { restoCouponRedemptions, restoCoupons, restoCustomers, restoLoyaltyEntries, type restoOrders } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { normalizePhone } from '../delivery/phone.js';
import { localDate } from '../reports/service.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import type { RestoLocationRow } from '../tenant/service.js';

type CouponRow = typeof restoCoupons.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;
export type AppliedCoupon = { coupon: CouponRow; amountMinor: number };

export const customersEnabled = (location: Pick<RestoLocationRow, 'settings'>) => isRestoFeatureEnabled(parseLocationSettings(location.settings), 'customers');
export const couponReason = (code: string) => `Cupón ${code}`;

/** La ficha de ese teléfono, si existe. Nunca la crea: eso exige consentimiento. */
export async function findCustomerId(dbOrTx: any, location: RestoLocationRow, phone: string): Promise<string | null> {
    const normalized = customersEnabled(location) ? normalizePhone(phone, location.countryCode) : null;
    if (!normalized) return null;
    const [row] = await dbOrTx.select({ id: restoCustomers.id }).from(restoCustomers)
        .where(and(eq(restoCustomers.accountId, location.accountId), eq(restoCustomers.phone, normalized))).limit(1);
    return row?.id ?? null;
}

/** Valida un cupón para ese subtotal y calcula su descuento. */
export async function resolveCoupon(dbOrTx: any, location: RestoLocationRow, code: string, subtotalMinor: number, now: Date, options: { forUpdate?: boolean } = {}): Promise<AppliedCoupon> {
    const invalid = (message: string) => new DomainError('validation', message, { fieldErrors: { couponCode: message }, reason: 'coupon' });
    let query = dbOrTx.select().from(restoCoupons).where(and(eq(restoCoupons.locationId, location.id), eq(restoCoupons.code, code.trim().toUpperCase()))).limit(1);
    if (options.forUpdate) query = query.for('update');
    const [coupon]: CouponRow[] = customersEnabled(location) ? await query : [];
    if (!coupon || !coupon.active) throw invalid('Ese cupón no existe o ya no está activo.');
    const today = localDate(location.timezone, now);
    if (coupon.startsOn && today < coupon.startsOn) throw invalid('Ese cupón todavía no empieza.');
    if (coupon.endsOn && today > coupon.endsOn) throw invalid('Ese cupón ya venció.');
    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) throw invalid('Ese cupón ya se usó todas las veces disponibles.');
    if (subtotalMinor < coupon.minSubtotalMinor) throw new DomainError('validation', 'Tu pedido no alcanza el mínimo de este cupón.', { fieldErrors: { couponCode: 'Tu pedido no alcanza el mínimo de este cupón.' }, reason: 'coupon_minimum', minSubtotalMinor: coupon.minSubtotalMinor });
    return { coupon, amountMinor: Math.min(subtotalMinor, coupon.kind === 'amount' ? coupon.value : Math.round((subtotalMinor * coupon.value) / 100)) };
}

export async function redeemCoupon(tx: any, { coupon, amountMinor }: AppliedCoupon, orderId: string, now: Date): Promise<void> {
    await tx.insert(restoCouponRedemptions).values({ orderId, couponId: coupon.id, amountMinor, createdAt: now });
    await tx.update(restoCoupons).set({ usedCount: sql`${restoCoupons.usedCount} + 1` }).where(eq(restoCoupons.id, coupon.id));
}

/** Único punto que cambia el saldo. Bloquea la ficha; sin saldo suficiente, falla. */
export async function addPoints(tx: any, entry: { customerId: string; locationId: string; orderId: string | null; kind: 'earn' | 'redeem' | 'adjust'; points: number; reason?: string | null; userId?: string | null; now: Date }): Promise<number> {
    const [customer] = await tx.select({ points: restoCustomers.points }).from(restoCustomers).where(eq(restoCustomers.id, entry.customerId)).limit(1).for('update');
    if (!customer) throw new DomainError('not_found', 'No encontramos a ese cliente.');
    // Anular un cobro cuyos puntos ya se usaron deja el saldo en cero, no en deuda.
    const points = entry.kind === 'earn' ? Math.max(entry.points, -customer.points) : entry.points;
    const balance = customer.points + points;
    if (balance < 0) throw new DomainError('conflict', 'El cliente no tiene saldo suficiente.', { reason: 'points' });
    if (points === 0) return balance;
    await tx.insert(restoLoyaltyEntries).values({
        customerId: entry.customerId, locationId: entry.locationId, orderId: entry.orderId, kind: entry.kind, points,
        reason: entry.reason ?? null, createdByUserId: entry.userId ?? null, createdAt: entry.now,
    });
    await tx.update(restoCustomers).set({ points: balance, updatedAt: entry.now }).where(eq(restoCustomers.id, entry.customerId));
    return balance;
}

/** Al anular el pedido o cambiar su descuento, devuelve el cupón y los puntos del premio. */
export async function releaseBenefits(tx: any, order: OrderRow, now: Date): Promise<void> {
    const [redemption] = await tx.delete(restoCouponRedemptions).where(eq(restoCouponRedemptions.orderId, order.id)).returning();
    if (redemption) await tx.update(restoCoupons).set({ usedCount: sql`greatest(${restoCoupons.usedCount} - 1, 0)` }).where(eq(restoCoupons.id, redemption.couponId));
    const spent: Array<{ customerId: string; total: number }> = await tx.select({ customerId: restoLoyaltyEntries.customerId, total: sql<number>`sum(${restoLoyaltyEntries.points})::int` })
        .from(restoLoyaltyEntries).where(and(eq(restoLoyaltyEntries.orderId, order.id), eq(restoLoyaltyEntries.kind, 'redeem'))).groupBy(restoLoyaltyEntries.customerId);
    for (const row of spent) {
        if (row.total < 0) await addPoints(tx, { customerId: row.customerId, locationId: order.locationId, orderId: order.id, kind: 'redeem', points: -row.total, reason: 'Premio no usado', now });
    }
}

import { logger } from '@simple/logger';
import { and, eq, gte, isNotNull, lte, or, sql } from 'drizzle-orm';
import { db, type DrizzleDb } from '../../db/index.js';
import {
    tiendaCoupons,
    tiendaOrderItems,
    tiendaOrders,
    tiendaProducts,
    tiendaProductVariants,
    tiendaStores,
} from '../../db/schema/index.js';
import {
    sendTiendaMercadoPagoReconnectEmail,
    sendTiendaOrderExpiredEmailToBuyer,
    sendTiendaOrderStatusEmailToBuyer,
    sendTiendaReactivatedOrderEmailToSeller,
    sendTiendaRefundRequiredEmails,
} from '../../lib/tiendas-email.js';
import { refreshMercadoPagoOperatorOAuthToken } from '../mercadopago/operator-oauth.js';
import { searchPaymentsByExternalReference } from '../mercadopago/service.js';
import {
    decideTiendaUnpaidOrder,
    isTiendaMpTokenExpired,
    shouldRefreshTiendaMpToken,
    TIENDA_PAYMENT_WINDOWS_MS,
} from './utils.js';

type Tx = Parameters<Parameters<DrizzleDb['transaction']>[0]>[0];
type OrderRow = typeof tiendaOrders.$inferSelect;
type StoreRow = typeof tiendaStores.$inferSelect;

// ─── Stock y cupones ─────────────────────────────────────────────────────────

/** Orden estable por producto, para que dos pedidos simultáneos no se bloqueen entre sí. */
async function loadItems(tx: Tx, orderId: string) {
    const items = await tx.select().from(tiendaOrderItems).where(eq(tiendaOrderItems.orderId, orderId));
    return items.sort((a, b) => `${a.productId}${a.variantId}`.localeCompare(`${b.productId}${b.variantId}`));
}

/** Devuelve a la vitrina lo que el pedido tenía reservado, incluido el uso del cupón. */
export async function releaseOrderReservation(tx: Tx, order: OrderRow): Promise<void> {
    for (const item of await loadItems(tx, order.id)) {
        if (item.variantId) {
            await tx.update(tiendaProductVariants)
                .set({ stock: sql`${tiendaProductVariants.stock} + ${item.quantity}`, updatedAt: new Date() })
                .where(eq(tiendaProductVariants.id, item.variantId));
        }
        if (item.productId) {
            await tx.update(tiendaProducts)
                .set({
                    stock: sql`${tiendaProducts.stock} + ${item.quantity}`,
                    salesCount: sql`GREATEST(0, ${tiendaProducts.salesCount} - ${item.quantity})`,
                    updatedAt: new Date(),
                })
                .where(eq(tiendaProducts.id, item.productId));
        }
    }
    if (order.couponId) {
        await tx.update(tiendaCoupons)
            .set({ usedCount: sql`GREATEST(0, ${tiendaCoupons.usedCount} - 1)`, updatedAt: new Date() })
            .where(eq(tiendaCoupons.id, order.couponId));
    }
}

class StockUnavailableError extends Error {}

/** Vuelve a reservar el pedido completo; si falta una sola unidad, no reserva nada. */
async function tryReserveOrderAgain(tx: Tx, order: OrderRow): Promise<boolean> {
    try {
        await tx.transaction(async (nested) => {
            const items = await loadItems(nested, order.id);
            if (items.length === 0) throw new StockUnavailableError();
            for (const item of items) {
                if (!item.productId || (item.variantSnapshot && !item.variantId)) throw new StockUnavailableError();
                if (item.variantId) {
                    const variant = await nested.update(tiendaProductVariants)
                        .set({ stock: sql`${tiendaProductVariants.stock} - ${item.quantity}`, updatedAt: new Date() })
                        .where(and(
                            eq(tiendaProductVariants.id, item.variantId),
                            gte(tiendaProductVariants.stock, item.quantity),
                        ))
                        .returning({ id: tiendaProductVariants.id });
                    if (variant.length === 0) throw new StockUnavailableError();
                }
                const product = await nested.update(tiendaProducts)
                    .set({
                        stock: sql`GREATEST(0, ${tiendaProducts.stock} - ${item.quantity})`,
                        salesCount: sql`${tiendaProducts.salesCount} + ${item.quantity}`,
                        updatedAt: new Date(),
                    })
                    .where(and(
                        eq(tiendaProducts.id, item.productId),
                        ...(item.variantId ? [] : [gte(tiendaProducts.stock, item.quantity)]),
                    ))
                    .returning({ id: tiendaProducts.id });
                if (product.length === 0) throw new StockUnavailableError();
            }
            if (order.couponId) {
                await nested.update(tiendaCoupons)
                    .set({ usedCount: sql`${tiendaCoupons.usedCount} + 1`, updatedAt: new Date() })
                    .where(eq(tiendaCoupons.id, order.couponId));
            }
        });
        return true;
    } catch (error) {
        if (error instanceof StockUnavailableError) return false;
        throw error;
    }
}

/** El cobro no llegó a crearse: se borra el pedido como si nunca hubiera existido. */
export async function discardUnpayableOrder(orderId: string): Promise<void> {
    await db.transaction(async (tx) => {
        const [order] = await tx.select().from(tiendaOrders).where(eq(tiendaOrders.id, orderId)).for('update');
        if (!order || order.status !== 'pending_payment') return;
        await releaseOrderReservation(tx, order);
        await tx.delete(tiendaOrders).where(eq(tiendaOrders.id, order.id));
    });
}

// ─── Pagos ───────────────────────────────────────────────────────────────────

/** Aplica al pedido un pago ya consultado a Mercado Pago. Repetir el mismo aviso no tiene efecto. */
export async function applyMercadoPagoPayment(
    orderId: string,
    store: StoreRow,
    paymentId: string,
    payment: Record<string, unknown>,
): Promise<{ ok: boolean; updated: boolean }> {
    if (String(payment.external_reference || '') !== orderId) return { ok: false, updated: false };
    const paymentStatus = String(payment.status || '').toLowerCase();

    const result = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(tiendaOrders).where(eq(tiendaOrders.id, orderId)).for('update');
        if (!order) return null;
        const now = new Date();

        if (paymentStatus === 'refunded' || paymentStatus === 'charged_back') {
            if (!['approved', 'refund_required'].includes(order.paymentStatus) || order.mpPaymentId !== paymentId) return null;
            // Si el pedido sigue abierto, la tienda decide si lo cancela; solo se registra la devolución.
            await tx.update(tiendaOrders)
                .set({
                    status: order.status === 'cancelled' ? 'refunded' : order.status,
                    paymentStatus: 'refunded',
                    updatedAt: now,
                })
                .where(eq(tiendaOrders.id, order.id));
            return { kind: 'refunded' as const, order };
        }

        if (paymentStatus !== 'approved' && paymentStatus !== 'authorized') return null;
        if (['approved', 'refund_required', 'refunded'].includes(order.paymentStatus)) return null;
        if (String(payment.currency_id ?? 'CLP').toUpperCase() !== 'CLP') {
            logger.error('[simpletiendas] Pago en otra moneda', undefined, { orderNumber: order.orderNumber, paymentId });
            return null;
        }
        if (!(Number(payment.transaction_amount) >= order.totalClp)) {
            logger.error('[simpletiendas] Pago por un monto menor al del pedido', undefined, { orderNumber: order.orderNumber, paymentId });
            return null;
        }

        const paid = { mpPaymentId: paymentId, paidAt: order.paidAt ?? now, updatedAt: now };
        if (order.status === 'cancelled') {
            // Solo se retoma si venció por falta de pago; si lo canceló la tienda, corresponde devolver.
            const reactivated = order.paymentStatus === 'expired' && await tryReserveOrderAgain(tx, order);
            await tx.update(tiendaOrders)
                .set(reactivated
                    ? { ...paid, status: 'paid', paymentStatus: 'approved', cancelledAt: null }
                    : { ...paid, paymentStatus: 'refund_required' })
                .where(eq(tiendaOrders.id, order.id));
            return { kind: reactivated ? 'reactivated' as const : 'refund_required' as const, order };
        }

        await tx.update(tiendaOrders)
            .set({
                ...paid,
                status: order.status === 'pending_payment' ? 'paid' : order.status,
                paymentStatus: 'approved',
            })
            .where(eq(tiendaOrders.id, order.id));
        return { kind: 'paid' as const, order };
    });

    if (!result) return { ok: true, updated: false };

    const { order } = result;
    const contact = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        storeName: store.displayName,
        buyerName: order.buyerName,
        buyerEmail: order.buyerEmail,
    };
    if (result.kind === 'refund_required') {
        void sendTiendaRefundRequiredEmails({ ...contact, sellerEmail: store.contactEmail, totalClp: order.totalClp });
    } else if (result.kind !== 'refunded') {
        void sendTiendaOrderStatusEmailToBuyer({ ...contact, newStatus: 'paid' });
        if (result.kind === 'reactivated') {
            void sendTiendaReactivatedOrderEmailToSeller({ ...contact, sellerEmail: store.contactEmail, totalClp: order.totalClp });
        }
    }
    return { ok: true, updated: true };
}

/** Cancela un pedido impago y devuelve su stock. Si justo se pagó, no hace nada. */
async function expireUnpaidOrder(orderId: string, storeName: string): Promise<boolean> {
    const expired = await db.transaction(async (tx) => {
        const [order] = await tx.select().from(tiendaOrders).where(eq(tiendaOrders.id, orderId)).for('update');
        if (!order || order.status !== 'pending_payment' || order.paymentStatus === 'approved') return null;
        await releaseOrderReservation(tx, order);
        const now = new Date();
        await tx.update(tiendaOrders)
            .set({ status: 'cancelled', paymentStatus: 'expired', cancelledAt: now, updatedAt: now })
            .where(eq(tiendaOrders.id, order.id));
        return order;
    });
    if (!expired) return false;
    void sendTiendaOrderExpiredEmailToBuyer({
        orderId: expired.id,
        orderNumber: expired.orderNumber,
        storeName,
        buyerName: expired.buyerName,
        buyerEmail: expired.buyerEmail,
    });
    return true;
}

export async function releaseExpiredTiendaOrders(now = new Date(), limit = 50): Promise<number> {
    const rows = await db
        .select({ order: tiendaOrders, store: tiendaStores })
        .from(tiendaOrders)
        .innerJoin(tiendaStores, eq(tiendaOrders.storeId, tiendaStores.id))
        .where(and(
            eq(tiendaOrders.status, 'pending_payment'),
            or(
                and(
                    eq(tiendaOrders.paymentMethod, 'mercadopago'),
                    lte(tiendaOrders.createdAt, new Date(now.getTime() - TIENDA_PAYMENT_WINDOWS_MS.mercadopagoRelease)),
                ),
                and(
                    eq(tiendaOrders.paymentMethod, 'bank_transfer'),
                    lte(tiendaOrders.createdAt, new Date(now.getTime() - TIENDA_PAYMENT_WINDOWS_MS.bankTransfer)),
                ),
            ),
        ))
        // Al azar: pedidos en espera de Mercado Pago no pueden tapar a los demás.
        .orderBy(sql`random()`)
        .limit(limit);

    let released = 0;
    for (const { order, store } of rows) {
        try {
            if (order.paymentMethod === 'mercadopago') {
                // Antes de cancelar se pregunta a Mercado Pago, por si el aviso de pago nunca llegó.
                let payments: Array<Record<string, unknown>> | null = null;
                try {
                    const accessToken = await getFreshStoreAccessToken(store);
                    if (accessToken) payments = await searchPaymentsByExternalReference(order.id, accessToken);
                } catch (error) {
                    logger.warn('[simpletiendas] No se pudo consultar el pago antes de vencer el pedido', {
                        orderNumber: order.orderNumber,
                        error: error instanceof Error ? error.message : String(error),
                    });
                }
                const approved = payments?.find((p) => ['approved', 'authorized'].includes(String(p.status)));
                if (approved) {
                    const applied = await applyMercadoPagoPayment(order.id, store, String(approved.id), approved);
                    if (applied.updated) continue;
                }
                const decision = decideTiendaUnpaidOrder({
                    ageMs: now.getTime() - order.createdAt.getTime(),
                    paymentStatuses: payments?.map((p) => String(p.status)) ?? null,
                });
                if (decision === 'wait') continue;
            }
            if (await expireUnpaidOrder(order.id, store.displayName)) released += 1;
        } catch (error) {
            logger.error(`[simpletiendas] Error al vencer pedido ${order.orderNumber}`, error);
        }
    }
    return released;
}

// ─── Conexión con Mercado Pago ───────────────────────────────────────────────

/**
 * Token vigente de la tienda; lo renueva si está por vencer.
 * Bloquea la fila porque cada código de renovación sirve una sola vez.
 */
export async function getFreshStoreAccessToken(store: StoreRow, now = new Date()): Promise<string | null> {
    if (!shouldRefreshTiendaMpToken(store, now)) {
        return isTiendaMpTokenExpired(store, now) ? null : store.mpAccessToken;
    }
    return db.transaction(async (tx) => {
        const [current] = await tx.select().from(tiendaStores).where(eq(tiendaStores.id, store.id)).for('update');
        if (!current) return null;
        const usable = isTiendaMpTokenExpired(current, now) ? null : current.mpAccessToken;
        if (!current.mpRefreshToken || !shouldRefreshTiendaMpToken(current, now)) return usable;

        const refreshed = await refreshMercadoPagoOperatorOAuthToken(current.mpRefreshToken);
        if (!refreshed) return usable;
        await tx.update(tiendaStores)
            .set({
                mpAccessToken: refreshed.accessToken,
                mpRefreshToken: refreshed.refreshToken ?? current.mpRefreshToken,
                ...(refreshed.publicKey ? { mpPublicKey: refreshed.publicKey } : {}),
                mpTokenExpiresAt: refreshed.expiresInSeconds
                    ? new Date(now.getTime() + refreshed.expiresInSeconds * 1000)
                    : null,
                updatedAt: new Date(),
            })
            .where(eq(tiendaStores.id, current.id));
        return refreshed.accessToken;
    });
}

/** Renovación diaria. Si no resulta, avisa al vendedor a 7, 3 y 1 día del vencimiento. */
export async function renewTiendaMercadoPagoConnections(now = new Date()): Promise<void> {
    const stores = await db.select().from(tiendaStores).where(and(
        isNotNull(tiendaStores.mpAccessToken),
        lte(tiendaStores.mpTokenExpiresAt, new Date(now.getTime() + TIENDA_PAYMENT_WINDOWS_MS.tokenRenewal)),
    ));
    for (const store of stores) {
        try {
            await getFreshStoreAccessToken(store, now);
            const [after] = await db.select().from(tiendaStores).where(eq(tiendaStores.id, store.id));
            if (!after?.mpAccessToken || !after.mpTokenExpiresAt) continue;
            const daysLeft = Math.floor((after.mpTokenExpiresAt.getTime() - now.getTime()) / 86_400_000);
            if ([7, 3, 1].includes(daysLeft)) {
                await sendTiendaMercadoPagoReconnectEmail({
                    sellerEmail: after.contactEmail,
                    storeName: after.displayName,
                    daysLeft,
                });
            }
        } catch (error) {
            logger.error(`[simpletiendas] Error al renovar Mercado Pago ${store.id}`, error);
        }
    }
}

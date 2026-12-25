import { and, asc, eq, inArray } from 'drizzle-orm';
import { restoLocations, restoOrders, type RestoOrderItemModifier } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import { PUBLIC_TOKEN_RE, type PublicCommandBase } from '../ordering/public.js';
import { loadOrderItems, OPEN_ORDER_STATUSES } from '../ordering/service.js';
import { getRestoMercadoPagoAccount } from '../settlement/mercadopago-account.js';
import { createPaymentLink } from '../settlement/mercadopago.js';
import { guestReservations, paidQuantities } from '../settlement/ledger.js';
import { dueOf } from '../settlement/split.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { RESTO_VERTICAL, type RestoLocationRow } from '../tenant/service.js';
import type { GuestPaymentInput } from './schemas.js';

type OrderRow = typeof restoOrders.$inferSelect;

/**
 * La cuenta que ve y paga el cliente: en una mesa, todo lo abierto de esa mesa;
 * si no, su propio pedido. La credencial es el seguimiento de un pedido que siga abierto.
 */
export async function loadGuestAccount(dbOrTx: any, trackingToken: string): Promise<{ order: OrderRow; orders: OrderRow[]; location: RestoLocationRow }> {
    const notFound = () => new DomainError('not_found', 'No encontramos esta cuenta.');
    if (!PUBLIC_TOKEN_RE.test(trackingToken)) throw notFound();
    const [order]: OrderRow[] = await dbOrTx.select().from(restoOrders).where(eq(restoOrders.trackingToken, trackingToken)).limit(1);
    if (!order || order.status === 'cancelled') throw notFound();
    const [location]: RestoLocationRow[] = await dbOrTx.select().from(restoLocations).where(eq(restoLocations.id, order.locationId)).limit(1);
    if (!location || !isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) throw notFound();
    const shared = order.tableId && (OPEN_ORDER_STATUSES as readonly string[]).includes(order.status);
    const orders: OrderRow[] = shared
        ? await dbOrTx.select().from(restoOrders)
            .where(and(eq(restoOrders.tableId, order.tableId as string), inArray(restoOrders.status, [...OPEN_ORDER_STATUSES])))
            .orderBy(asc(restoOrders.number))
        : [order];
    return { order, orders, location };
}

/** Cerrado, el pedido ya no se paga desde el teléfono: lo resuelve el local. */
export async function guestCanPay(db: any, order: OrderRow, location: RestoLocationRow): Promise<boolean> {
    if (order.status === 'cancelled' || order.status === 'closed') return false;
    if (order.channel !== 'delivery' && !parseLocationSettings(location.settings).guestPayments) return false;
    return Boolean(await getRestoMercadoPagoAccount(db, order.accountId));
}

export type GuestBillDto = {
    tableName: string | null;
    currency: string;
    totalMinor: number;
    paidMinor: number;
    /** Lo que otra persona de la mesa está pagando en este momento. */
    reservedMinor: number;
    /** Lo que esta persona puede pagar ahora. */
    dueMinor: number;
    tipSuggestionPercent: number;
    canPayOnline: boolean;
    orders: Array<{
        id: string;
        number: number;
        subtotalMinor: number;
        deliveryFeeMinor: number;
        discountMinor: number;
        totalMinor: number;
        /** Ya sin lo que otros están pagando. */
        dueMinor: number;
        items: Array<{ id: string; name: string; quantity: number; paidQuantity: number; unitPriceMinor: number; lineTotalMinor: number; modifiers: RestoOrderItemModifier[] }>;
    }>;
};

export async function getGuestBill(db: any, trackingToken: string, guestKey: string | null): Promise<GuestBillDto> {
    const { order, orders, location } = await loadGuestAccount(db, trackingToken);
    const ids = orders.map((row) => row.id);
    const items = await loadOrderItems(db, ids);
    const paid = await paidQuantities(db, ids);
    const reserved = await guestReservations(db, ids, order.tableId ? guestKey : order.trackingToken, new Date());
    const sum = (pick: (row: OrderRow) => number) => orders.reduce((total, row) => total + pick(row), 0);
    const due = sum(dueOf);
    const reservedMinor = Math.min(due, [...reserved.amounts.values()].reduce((total, value) => total + value, 0));
    return {
        tableName: order.tableName,
        currency: order.currency,
        totalMinor: sum((row) => row.totalMinor),
        paidMinor: sum((row) => row.paidMinor),
        reservedMinor,
        dueMinor: due - reservedMinor,
        tipSuggestionPercent: order.channel === 'delivery' ? 0 : parseLocationSettings(location.settings).tipSuggestionPercent,
        canPayOnline: await guestCanPay(db, order, location),
        orders: orders.map((row) => ({
            id: row.id,
            number: row.number,
            subtotalMinor: row.subtotalMinor,
            deliveryFeeMinor: row.deliveryFeeMinor,
            discountMinor: row.discountMinor,
            totalMinor: row.totalMinor,
            dueMinor: Math.max(0, dueOf(row) - (reserved.amounts.get(row.id) ?? 0)),
            items: (items.get(row.id) ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            quantity: item.quantity,
            paidQuantity: row.paidAt ? item.quantity : Math.min(item.quantity, (paid.get(item.id) ?? 0) + (reserved.items.get(item.id) ?? 0)),
            unitPriceMinor: item.unitPriceMinor,
            lineTotalMinor: item.lineTotalMinor,
            modifiers: (item.modifiers ?? []) as RestoOrderItemModifier[],
            })),
        })),
    };
}

/** Enlace de Mercado Pago pedido por el cliente, por toda la cuenta o su parte. */
export async function requestGuestPaymentCommand(tx: any, trackingToken: string, input: GuestPaymentInput, base: PublicCommandBase): Promise<{ value: { paymentId: string }; events: DomainEventEnvelope[] }> {
    const { order, orders, location } = await loadGuestAccount(tx, trackingToken);
    if (!await guestCanPay(tx, order, location)) throw new DomainError('precondition_failed', 'Este local no recibe pagos desde el teléfono. Pide la cuenta al personal.', { reason: 'not_available' });
    const unpaid = orders.filter((row) => !row.paidAt);
    if (unpaid.length === 0) throw new DomainError('conflict', 'La cuenta ya está pagada.', { reason: 'already_paid' });
    if (order.channel === 'delivery' && input.tipMinor > 0) throw new DomainError('validation', 'El despacho no lleva propina.');
    return createPaymentLink(tx, {
        actor: { type: 'public' }, vertical: RESTO_VERTICAL, businessId: location.accountId, locationId: location.id,
        correlationId: base.correlationId, causationId: base.causationId, now: base.now,
    }, location, { orderIds: unpaid.map((row) => row.id), split: input.split, tipMinor: input.tipMinor, expectedAmountMinor: input.expectedAmountMinor }, null,
    // Un pedido propio tiene un solo pagador: desde otro teléfono se reemplaza el enlace, no se espera.
    { guestKey: order.tableId ? input.guestKey : order.trackingToken, returnOrderId: order.id });
}

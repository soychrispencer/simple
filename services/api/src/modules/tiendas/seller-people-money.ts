import { and, asc, desc, eq, gte, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import { dateKey, monthStart, todayKey, zonedDayStart, zonedParts } from '@simple/utils';
import { db } from '../../db/index.js';
import { tiendaOrderItems, tiendaOrders } from '../../db/schema/index.js';
import { buildCsvDocument } from '../../lib/csv.js';
import { likeContains } from '../../lib/like-pattern.js';

/** El dinero llegó y sigue siendo de la tienda: pagado, sin cancelar y sin devolver. */
export const receivedOrder = sql`(${tiendaOrders.paidAt} IS NOT NULL AND ${tiendaOrders.status} NOT IN ('cancelled','refunded') AND ${tiendaOrders.paymentStatus} NOT IN ('refund_required','refunded'))`;

/** Un pedido de verdad: fuera los cancelados y los pagos de Mercado Pago que no se terminaron. */
const realOrder = sql`(${tiendaOrders.status} NOT IN ('cancelled','refunded') AND ${tiendaOrders.paymentStatus} <> 'refunded' AND NOT (${tiendaOrders.status} = 'pending_payment' AND ${tiendaOrders.paymentMethod} = 'mercadopago'))`;

const owedOrder = sql`(${realOrder} AND ${tiendaOrders.paidAt} IS NULL)`;
const mustRefundOrder = sql`${tiendaOrders.paymentStatus} = 'refund_required'`;

const EXPORT_MAX_ROWS = 10_000;
const LIST_MAX_ROWS = 100;

// ─── Clientes ────────────────────────────────────────────────────────────────

export const TIENDA_CUSTOMER_SORTS = ['recent', 'spent', 'orders'] as const;
export type TiendaCustomerSort = (typeof TIENDA_CUSTOMER_SORTS)[number];

const spentClp = sql<number>`COALESCE(SUM(${tiendaOrders.totalClp}) FILTER (WHERE ${receivedOrder}), 0)::bigint`.mapWith(Number);
const ordersCount = sql<number>`COUNT(*)::int`;
const lastOrderAt = sql<string>`MAX(${tiendaOrders.createdAt})`;

async function queryCustomers(storeId: string, options: { q?: string; sort?: TiendaCustomerSort; limit: number }) {
    const conditions: SQL[] = [eq(tiendaOrders.storeId, storeId), realOrder];
    const term = options.q?.trim();
    if (term) {
        // Se busca en cualquiera de sus pedidos, pero se cuentan todos.
        const pattern = likeContains(term);
        conditions.push(sql`${tiendaOrders.buyerUserId} IN (
            SELECT found.buyer_user_id FROM tienda_orders found
            WHERE found.store_id = ${storeId}
              AND (found.buyer_name ILIKE ${pattern} OR found.buyer_email ILIKE ${pattern} OR found.buyer_phone ILIKE ${pattern})
        )`);
    }
    const order = options.sort === 'spent' ? desc(spentClp) : options.sort === 'orders' ? desc(ordersCount) : desc(lastOrderAt);
    const rows = await db
        .select({
            id: tiendaOrders.buyerUserId,
            name: sql<string>`(ARRAY_AGG(${tiendaOrders.buyerName} ORDER BY ${tiendaOrders.createdAt} DESC))[1]`,
            email: sql<string>`(ARRAY_AGG(${tiendaOrders.buyerEmail} ORDER BY ${tiendaOrders.createdAt} DESC))[1]`,
            phone: sql<string | null>`(ARRAY_AGG(${tiendaOrders.buyerPhone} ORDER BY ${tiendaOrders.createdAt} DESC) FILTER (WHERE ${tiendaOrders.buyerPhone} IS NOT NULL))[1]`,
            ordersCount,
            spentClp,
            lastOrderAt,
        })
        .from(tiendaOrders)
        .where(and(...conditions))
        .groupBy(tiendaOrders.buyerUserId)
        .orderBy(order, desc(lastOrderAt), asc(tiendaOrders.buyerUserId))
        .limit(options.limit);
    return rows.map((row) => ({ ...row, lastOrderAt: new Date(row.lastOrderAt).toISOString() }));
}

export async function listTiendaCustomers(storeId: string, options: { q?: string; sort?: TiendaCustomerSort }) {
    const [items, [count]] = await Promise.all([
        queryCustomers(storeId, { ...options, limit: LIST_MAX_ROWS }),
        db
            .select({ total: sql<number>`COUNT(DISTINCT ${tiendaOrders.buyerUserId})::int` })
            .from(tiendaOrders)
            .where(and(eq(tiendaOrders.storeId, storeId), realOrder)),
    ]);
    return { items, total: count?.total ?? 0 };
}

/** Lo que ha comprado una persona en esta tienda, de lo más nuevo a lo más antiguo. */
export async function listTiendaCustomerOrders(storeId: string, buyerUserId: string) {
    const orders = await db
        .select({
            id: tiendaOrders.id,
            orderNumber: tiendaOrders.orderNumber,
            status: tiendaOrders.status,
            totalClp: tiendaOrders.totalClp,
            createdAt: tiendaOrders.createdAt,
        })
        .from(tiendaOrders)
        .where(and(eq(tiendaOrders.storeId, storeId), eq(tiendaOrders.buyerUserId, buyerUserId), realOrder))
        .orderBy(desc(tiendaOrders.createdAt))
        .limit(LIST_MAX_ROWS);
    if (orders.length === 0) return [];
    const items = await db
        .select({ orderId: tiendaOrderItems.orderId, title: tiendaOrderItems.titleSnapshot, quantity: tiendaOrderItems.quantity })
        .from(tiendaOrderItems)
        .where(inArray(tiendaOrderItems.orderId, orders.map((order) => order.id)));
    return orders.map((order) => ({
        ...order,
        createdAt: order.createdAt.toISOString(),
        items: items.filter((item) => item.orderId === order.id).map(({ title, quantity }) => ({ title, quantity })),
    }));
}

export async function exportTiendaCustomersCsv(storeId: string) {
    const rows = await queryCustomers(storeId, { limit: EXPORT_MAX_ROWS });
    return {
        filename: `clientes-simpletiendas-${todayKey()}.csv`,
        csv: buildCsvDocument(
            ['Nombre', 'Correo', 'Teléfono', 'Pedidos', 'Ha gastado', 'Último pedido'],
            rows.map((row) => [row.name, row.email, row.phone, row.ordersCount, row.spentClp, dateKey(new Date(row.lastOrderAt))]),
        ),
    };
}

// ─── Finanzas ────────────────────────────────────────────────────────────────

export const TIENDA_FINANCE_PERIODS = ['month', 'last_month', 'year', 'all'] as const;
export type TiendaFinancePeriod = (typeof TIENDA_FINANCE_PERIODS)[number];

/** Desde cuándo y hasta cuándo, en hora de Chile. */
export function tiendaFinanceRange(period: TiendaFinancePeriod, now = new Date()): { from: Date | null; to: Date | null } {
    if (period === 'month') return { from: monthStart(now), to: null };
    if (period === 'last_month') return { from: monthStart(now, null, -1), to: monthStart(now) };
    if (period === 'year') return { from: zonedDayStart(zonedParts(now).year, 1, 1), to: null };
    return { from: null, to: null };
}

function paidWithin(period: TiendaFinancePeriod): SQL[] {
    const { from, to } = tiendaFinanceRange(period);
    return [...(from ? [gte(tiendaOrders.paidAt, from)] : []), ...(to ? [lt(tiendaOrders.paidAt, to)] : [])];
}

const paymentColumns = {
    id: tiendaOrders.id,
    orderNumber: tiendaOrders.orderNumber,
    buyerName: tiendaOrders.buyerName,
    buyerEmail: tiendaOrders.buyerEmail,
    paymentMethod: tiendaOrders.paymentMethod,
    subtotalClp: tiendaOrders.subtotalClp,
    discountClp: tiendaOrders.discountClp,
    shippingCostClp: tiendaOrders.shippingCostClp,
    totalClp: tiendaOrders.totalClp,
    paidAt: tiendaOrders.paidAt,
};

function queryPayments(storeId: string, period: TiendaFinancePeriod, limit: number) {
    return db
        .select(paymentColumns)
        .from(tiendaOrders)
        .where(and(eq(tiendaOrders.storeId, storeId), receivedOrder, ...paidWithin(period)))
        .orderBy(desc(tiendaOrders.paidAt), asc(tiendaOrders.id))
        .limit(limit);
}

export async function getTiendaFinance(storeId: string, period: TiendaFinancePeriod) {
    const store = eq(tiendaOrders.storeId, storeId);
    const amount = (column: typeof tiendaOrders.totalClp | typeof tiendaOrders.shippingCostClp | typeof tiendaOrders.discountClp, when?: SQL) => (
        when
            ? sql<number>`COALESCE(SUM(${column}) FILTER (WHERE ${when}), 0)::bigint`.mapWith(Number)
            : sql<number>`COALESCE(SUM(${column}), 0)::bigint`.mapWith(Number)
    );
    const [methods, [open], [returned], payments] = await Promise.all([
        db
            .select({
                paymentMethod: tiendaOrders.paymentMethod,
                ordersCount: sql<number>`COUNT(*)::int`,
                receivedClp: amount(tiendaOrders.totalClp),
                shippingClp: amount(tiendaOrders.shippingCostClp),
                discountClp: amount(tiendaOrders.discountClp),
            })
            .from(tiendaOrders)
            .where(and(store, receivedOrder, ...paidWithin(period)))
            .groupBy(tiendaOrders.paymentMethod),
        // Lo pendiente es de hoy, sin importar el período elegido.
        db
            .select({
                owedClp: amount(tiendaOrders.totalClp, owedOrder),
                owedCount: sql<number>`COUNT(*) FILTER (WHERE ${owedOrder})::int`,
                toRefundClp: amount(tiendaOrders.totalClp, mustRefundOrder),
                toRefundCount: sql<number>`COUNT(*) FILTER (WHERE ${mustRefundOrder})::int`,
                everPaid: sql<boolean>`COALESCE(BOOL_OR(${tiendaOrders.paidAt} IS NOT NULL), false)`,
            })
            .from(tiendaOrders)
            .where(store),
        db
            .select({ refundedClp: amount(tiendaOrders.totalClp) })
            .from(tiendaOrders)
            .where(and(store, or(eq(tiendaOrders.paymentStatus, 'refunded'), eq(tiendaOrders.status, 'refunded')), ...paidWithin(period))),
        queryPayments(storeId, period, LIST_MAX_ROWS),
    ]);
    const total = (key: 'ordersCount' | 'receivedClp' | 'shippingClp' | 'discountClp') => methods.reduce((sum, row) => sum + row[key], 0);
    return {
        period,
        receivedClp: total('receivedClp'),
        ordersCount: total('ordersCount'),
        shippingClp: total('shippingClp'),
        discountClp: total('discountClp'),
        refundedClp: returned?.refundedClp ?? 0,
        owedClp: open?.owedClp ?? 0,
        owedCount: open?.owedCount ?? 0,
        toRefundClp: open?.toRefundClp ?? 0,
        toRefundCount: open?.toRefundCount ?? 0,
        isEmpty: !open?.everPaid && !open?.owedCount,
        methods: methods.map(({ paymentMethod, ordersCount: count, receivedClp }) => ({ paymentMethod, ordersCount: count, receivedClp })).sort((a, b) => b.receivedClp - a.receivedClp),
        payments: payments.map((row) => ({
            id: row.id,
            orderNumber: row.orderNumber,
            buyerName: row.buyerName,
            paymentMethod: row.paymentMethod,
            totalClp: row.totalClp,
            paidAt: row.paidAt!.toISOString(),
        })),
    };
}

const METHOD_LABELS: Record<string, string> = { mercadopago: 'Mercado Pago', bank_transfer: 'Transferencia', cash_on_pickup: 'Pago al retirar' };

export async function exportTiendaPaymentsCsv(storeId: string, period: TiendaFinancePeriod) {
    const rows = await queryPayments(storeId, period, EXPORT_MAX_ROWS);
    return {
        filename: `pagos-simpletiendas-${todayKey()}.csv`,
        csv: buildCsvDocument(
            ['Fecha de pago', 'Pedido', 'Cliente', 'Correo', 'Medio de pago', 'Productos', 'Descuento', 'Envío', 'Total'],
            rows.map((row) => [dateKey(row.paidAt!), row.orderNumber, row.buyerName, row.buyerEmail, METHOD_LABELS[row.paymentMethod] ?? row.paymentMethod, row.subtotalClp, row.discountClp, row.shippingCostClp, row.totalClp]),
        ),
    };
}

/** Cómo va una tienda en un período. «Vendido» usa la misma regla que Finanzas: pagado, sin cancelar y sin devolver. */
import { and, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { buildInsights, inInsightRange, insightRanges, insightRanking, normalizeTimezone, type InsightPeriod } from '@simple/utils';
import { db } from '../../db/index.js';
import { tiendaOrderItems, tiendaOrders, tiendaProducts } from '../../db/schema/index.js';
import { dailyViewsOf, viewsWithin } from '../platform/item-views.js';
import { receivedOrder } from './seller-people-money.js';

export async function tiendaInsights(storeId: string, period: InsightPeriod, now = new Date()) {
    const timezone = normalizeTimezone(null);
    const { current, previous } = insightRanges(period, now, timezone);
    const mine = and(eq(tiendaOrders.storeId, storeId), receivedOrder);
    const [orders, firstBuys, products] = await Promise.all([
        db.select({
            id: tiendaOrders.id, at: tiendaOrders.paidAt, total: tiendaOrders.totalClp, buyer: tiendaOrders.buyerUserId,
            method: tiendaOrders.paymentMethod, delivery: tiendaOrders.deliveryMethod, address: tiendaOrders.shippingAddress,
        }).from(tiendaOrders).where(and(mine, gte(tiendaOrders.paidAt, previous.start), lt(tiendaOrders.paidAt, current.end))),
        db.select({ buyer: tiendaOrders.buyerUserId, at: sql`min(${tiendaOrders.paidAt})`.mapWith(tiendaOrders.paidAt) }).from(tiendaOrders).where(mine).groupBy(tiendaOrders.buyerUserId),
        db.select({ id: tiendaProducts.id, title: tiendaProducts.title }).from(tiendaProducts).where(eq(tiendaProducts.storeId, storeId)),
    ]);
    const [items, views] = await Promise.all([
        orders.length ? db.select({ orderId: tiendaOrderItems.orderId, productId: tiendaOrderItems.productId, title: tiendaOrderItems.titleSnapshot, quantity: tiendaOrderItems.quantity, total: tiendaOrderItems.lineTotalClp })
            .from(tiendaOrderItems).where(inArray(tiendaOrderItems.orderId, orders.map((order) => order.id))) : [],
        dailyViewsOf('tiendas', products.map((product) => product.id), previous.start),
    ]);
    const paidAt = new Map(orders.map((order) => [order.id, order.at]));
    const titles = new Map(products.map((product) => [product.id, product.title]));
    return buildInsights({
        period, now, timezone,
        totalsOf: (range) => {
            const rows = orders.filter((order) => inInsightRange(order.at, range));
            const revenue = rows.reduce((sum, order) => sum + order.total, 0);
            return {
                revenue,
                orders: rows.length,
                units: items.reduce((sum, item) => (inInsightRange(paidAt.get(item.orderId), range) ? sum + item.quantity : sum), 0),
                averageOrder: rows.length ? Math.round(revenue / rows.length) : 0,
                newBuyers: firstBuys.filter((row) => inInsightRange(row.at as Date | null, range)).length,
                visits: viewsWithin(views, range),
            };
        },
        listsOf: (range) => {
            const rows = orders.filter((order) => inInsightRange(order.at, range));
            return {
                products: insightRanking(items.filter((item) => inInsightRange(paidAt.get(item.orderId), range)), (item) => item.productId ?? item.title, (item) => ({ label: item.title, count: item.quantity, amount: item.total })),
                visited: insightRanking(views.filter((row) => inInsightRange(row.at, range)), (row) => row.itemId, (row) => ({ label: titles.get(row.itemId) ?? 'Producto', count: row.views, amount: 0 })),
                methods: insightRanking(rows, (order) => order.method, (order) => ({ label: order.method, count: 1, amount: order.total })),
                places: insightRanking(rows, (order) => (order.delivery === 'pickup' ? 'pickup' : order.address?.communeName ?? 'other'), (order) => ({ label: order.delivery === 'pickup' ? 'Retiro en tu local' : order.address?.communeName ?? 'Sin comuna', count: 1, amount: order.total })),
            };
        },
    });
}

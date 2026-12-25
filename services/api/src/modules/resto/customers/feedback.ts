import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import { restoFeedback, restoOrders } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { parseLocationSettings } from '../shared/flags.js';
import type { RestoLocationRow } from '../tenant/service.js';
import { customersEnabled } from './benefits.js';

type OrderRow = typeof restoOrders.$inferSelect;
const DAY_MS = 24 * 60 * 60_000;

export type PublicFeedbackDto = { rating: number | null; googleUrl: string | null };

/** Se puede opinar una vez que se comió: entregado, cerrado o pagado, y hasta una semana después. */
export async function publicFeedback(dbOrTx: any, order: OrderRow, location: RestoLocationRow, now = new Date()): Promise<PublicFeedbackDto | null> {
    const { feedback } = parseLocationSettings(location.settings);
    if (!feedback.enabled || !customersEnabled(location)) return null;
    if (!['served', 'closed'].includes(order.status) || now.getTime() - order.placedAt.getTime() > 7 * DAY_MS) return null;
    const [given] = await dbOrTx.select({ rating: restoFeedback.rating }).from(restoFeedback).where(eq(restoFeedback.orderId, order.id)).limit(1);
    return { rating: given?.rating ?? null, googleUrl: feedback.googleUrl };
}

export async function insertFeedback(tx: any, order: OrderRow, location: RestoLocationRow, input: { rating: number; comment: string | null }, now: Date): Promise<void> {
    if (!await publicFeedback(tx, order, location, now)) throw new DomainError('precondition_failed', 'Podrás opinar cuando recibas tu pedido.');
    const [row] = await tx.insert(restoFeedback).values({ orderId: order.id, locationId: location.id, ...input, createdAt: now }).onConflictDoNothing().returning();
    if (!row) throw new DomainError('conflict', 'Ya recibimos tu opinión. ¡Gracias!');
}

export type FeedbackListDto = {
    /** Últimos 90 días. */
    average: number | null;
    count: number;
    distribution: number[];
    pending: number;
    items: Array<{ orderId: string; orderNumber: number; rating: number; comment: string | null; customerId: string | null; customerName: string | null; tableName: string | null; createdAt: string; reviewed: boolean }>;
};

export async function listFeedback(db: any, location: RestoLocationRow, now = new Date()): Promise<FeedbackListDto> {
    const where = and(eq(restoFeedback.locationId, location.id), gte(restoFeedback.createdAt, new Date(now.getTime() - 90 * DAY_MS)));
    const totals: Array<{ rating: number; count: number; pending: number }> = await db.select({
        rating: restoFeedback.rating, count: sql<number>`count(*)::int`, pending: sql<number>`count(*) filter (where ${restoFeedback.reviewedAt} is null)::int`,
    }).from(restoFeedback).where(where).groupBy(restoFeedback.rating);
    const rows: Array<{ feedback: typeof restoFeedback.$inferSelect; order: OrderRow }> = await db.select({ feedback: restoFeedback, order: restoOrders }).from(restoFeedback)
        .innerJoin(restoOrders, eq(restoOrders.id, restoFeedback.orderId)).where(where).orderBy(desc(restoFeedback.createdAt)).limit(200);
    const count = totals.reduce((sum, row) => sum + row.count, 0);
    return {
        average: count ? Math.round((totals.reduce((sum, row) => sum + row.rating * row.count, 0) / count) * 10) / 10 : null,
        count,
        distribution: [1, 2, 3, 4, 5].map((rating) => totals.find((row) => row.rating === rating)?.count ?? 0),
        pending: totals.reduce((sum, row) => sum + row.pending, 0),
        items: rows.map(({ feedback, order }) => ({
            orderId: order.id, orderNumber: order.number, rating: feedback.rating, comment: feedback.comment, customerId: order.customerId,
            customerName: order.customerName, tableName: order.tableName, createdAt: feedback.createdAt.toISOString(), reviewed: feedback.reviewedAt !== null,
        })),
    };
}

export async function reviewFeedback(db: any, location: RestoLocationRow, orderId: string): Promise<void> {
    await db.update(restoFeedback).set({ reviewedAt: new Date() }).where(and(eq(restoFeedback.orderId, orderId), eq(restoFeedback.locationId, location.id), isNull(restoFeedback.reviewedAt)));
}

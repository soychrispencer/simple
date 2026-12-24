import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketFavorites, ticketFollows, ticketOrders, ticketOrganizers, ticketReviews } from '../../db/schema/tickets.js';
import { getOrganizerReputation } from './event-config.js';
import { listPublicTicketEvents } from './events.js';
import { isPaidOrderStatus } from './pricing.js';
import { TicketDomainError } from './utils.js';
import type { TicketEventView, TicketReviewView } from '@simple/types';

async function findOrganizer(slug: string) {
    const [row] = await db.select().from(ticketOrganizers).where(eq(ticketOrganizers.slug, slug.trim().toLowerCase()));
    if (!row) throw new TicketDomainError('Organizador no encontrado.', 'ORGANIZER_NOT_FOUND', 404);
    return row;
}

export async function setFollow(userId: string, organizerSlug: string, follow: boolean): Promise<{ ok: true; following: boolean; followers: number }> {
    const organizer = await findOrganizer(organizerSlug);
    if (follow) await db.insert(ticketFollows).values({ userId, organizerId: organizer.id }).onConflictDoNothing();
    else await db.delete(ticketFollows).where(and(eq(ticketFollows.userId, userId), eq(ticketFollows.organizerId, organizer.id)));
    const { followers } = await getOrganizerReputation(organizer.id);
    return { ok: true, following: follow, followers };
}

export async function setFavorite(userId: string, eventSlug: string, favorite: boolean): Promise<{ ok: true; favorite: boolean }> {
    const [event] = await db.select({ id: ticketEvents.id }).from(ticketEvents).where(eq(ticketEvents.slug, eventSlug.trim().toLowerCase()));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    if (favorite) await db.insert(ticketFavorites).values({ userId, eventId: event.id }).onConflictDoNothing();
    else await db.delete(ticketFavorites).where(and(eq(ticketFavorites.userId, userId), eq(ticketFavorites.eventId, event.id)));
    return { ok: true, favorite };
}

export async function getMyCommunity(userId: string): Promise<{ ok: true; favorites: TicketEventView[]; favoriteSlugs: string[]; following: Array<{ slug: string; displayName: string; logoUrl: string | null }> }> {
    const [favorites, following] = await Promise.all([
        db.select({ id: ticketEvents.id, slug: ticketEvents.slug }).from(ticketFavorites).innerJoin(ticketEvents, eq(ticketEvents.id, ticketFavorites.eventId)).where(eq(ticketFavorites.userId, userId)),
        db.select({ slug: ticketOrganizers.slug, displayName: ticketOrganizers.displayName, logoUrl: ticketOrganizers.logoUrl }).from(ticketFollows)
            .innerJoin(ticketOrganizers, eq(ticketOrganizers.id, ticketFollows.organizerId)).where(eq(ticketFollows.userId, userId)),
    ]);
    const events = favorites.length ? await listPublicTicketEvents({ ids: favorites.map((f) => f.id), includePast: true, limit: 60 }) : [];
    return { ok: true, favorites: events, favoriteSlugs: favorites.map((f) => f.slug), following };
}

export async function createReview(order: typeof ticketOrders.$inferSelect, input: { rating: number; comment?: string }): Promise<{ ok: true }> {
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, order.eventId));
    if (!event || !isPaidOrderStatus(order.status) || order.channel === 'addons') throw new TicketDomainError('Solo pueden opinar quienes compraron.', 'REVIEW_NOT_ALLOWED', 403);
    if (event.endsAt > new Date()) throw new TicketDomainError('Podrás opinar cuando termine el evento.', 'EVENT_NOT_ENDED', 409);
    const lastInitial = order.buyerLastName && order.buyerLastName !== '-' ? ` ${order.buyerLastName[0]!.toUpperCase()}.` : '';
    const inserted = await db.insert(ticketReviews).values({
        accountId: order.accountId, eventId: event.id, organizerId: event.organizerId, orderId: order.id,
        authorName: `${order.buyerFirstName}${lastInitial}`, rating: input.rating, comment: input.comment?.trim() ?? '',
    }).onConflictDoNothing().returning({ id: ticketReviews.id });
    if (inserted.length === 0) throw new TicketDomainError('Ya dejaste tu opinión para esta compra.', 'ALREADY_REVIEWED', 409);
    return { ok: true };
}

const mapReview = (row: { review: typeof ticketReviews.$inferSelect; eventTitle: string }): TicketReviewView => ({
    id: row.review.id, eventTitle: row.eventTitle, authorName: row.review.authorName, rating: row.review.rating,
    comment: row.review.comment, reply: row.review.reply, createdAt: row.review.createdAt.toISOString(),
});

export async function listOrganizerReviews(slug: string): Promise<{ ok: true; reviews: TicketReviewView[] }> {
    const organizer = await findOrganizer(slug);
    const rows = await db.select({ review: ticketReviews, eventTitle: ticketEvents.title }).from(ticketReviews)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketReviews.eventId)).where(eq(ticketReviews.organizerId, organizer.id)).orderBy(desc(ticketReviews.createdAt)).limit(30);
    return { ok: true, reviews: rows.map(mapReview) };
}

export async function listAccountReviews(accountId: string): Promise<TicketReviewView[]> {
    const rows = await db.select({ review: ticketReviews, eventTitle: ticketEvents.title }).from(ticketReviews)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketReviews.eventId)).where(eq(ticketReviews.accountId, accountId)).orderBy(desc(ticketReviews.createdAt)).limit(200);
    return rows.map(mapReview);
}

export async function replyReview(accountId: string, reviewId: string, reply: string): Promise<{ ok: true }> {
    const rows = await db.update(ticketReviews).set({ reply: reply.trim() || null, repliedAt: reply.trim() ? new Date() : null })
        .where(and(eq(ticketReviews.id, reviewId), eq(ticketReviews.accountId, accountId))).returning({ id: ticketReviews.id });
    if (rows.length === 0) throw new TicketDomainError('Opinión no encontrada.', 'REVIEW_NOT_FOUND', 404);
    return { ok: true };
}

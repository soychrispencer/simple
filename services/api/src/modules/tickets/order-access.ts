import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketOrders, tickets, ticketTokens } from '../../db/schema/tickets.js';
import { TicketDomainError, verifyOrderAccessToken, verifyTicketAccessToken } from './utils.js';

export type OrderCredentials = { publicId: string; accessToken?: string | null; authenticatedUserId?: string | null };

/** Orden a la que se puede entrar con el enlace del correo o con la cuenta que compró. */
export async function requireOrderAccess(input: OrderCredentials): Promise<typeof ticketOrders.$inferSelect> {
    const order = await db.query.ticketOrders.findFirst({ where: eq(ticketOrders.publicId, input.publicId.trim()) });
    if (!order) throw new TicketDomainError('Orden no encontrada.', 'ORDER_NOT_FOUND', 404);
    const allowed = Boolean(input.accessToken && verifyOrderAccessToken(order.id, order.accessTokenHash, input.accessToken))
        || Boolean(input.authenticatedUserId && order.buyerUserId === input.authenticatedUserId);
    if (!allowed) throw new TicketDomainError('No tienes permiso para acceder a esta orden.', 'ORDER_FORBIDDEN', 403);
    return order;
}

/** Entrada individual abierta por su titular. */
export async function requireTicketAccess(code: string, token?: string | null) {
    const [row] = await db.select({ ticket: tickets, token: ticketTokens, order: ticketOrders }).from(tickets)
        .innerJoin(ticketTokens, eq(ticketTokens.ticketId, tickets.id))
        .innerJoin(ticketOrders, eq(ticketOrders.id, tickets.orderId))
        .where(eq(tickets.publicCode, code.trim().toUpperCase())).limit(1);
    if (!row || !token || !verifyTicketAccessToken(row.ticket.id, row.token.tokenHash, token)) {
        throw new TicketDomainError('Este enlace ya no es válido. Pide a quien te envió la entrada que la reenvíe.', 'TICKET_FORBIDDEN', 403);
    }
    return row;
}

export async function requireOwnedEvent(accountId: string, eventId: string): Promise<void> {
    const [row] = /^[0-9a-f-]{36}$/i.test(eventId)
        ? await db.select({ id: ticketEvents.id }).from(ticketEvents).where(and(eq(ticketEvents.id, eventId), eq(ticketEvents.accountId, accountId)))
        : [];
    if (!row) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
}

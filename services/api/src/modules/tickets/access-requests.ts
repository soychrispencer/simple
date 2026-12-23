import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketAccessRequests, ticketEvents, ticketTypes } from '../../db/schema/tickets.js';
import { sendTicketsMail } from './mailer.js';
import { generateOpaqueToken, getTicketsSecret, logTicketAudit, resolveTicketsAppOrigin, TicketDomainError } from './utils.js';
import type { TicketAccessRequestView } from '@simple/types';

type RequestRow = typeof ticketAccessRequests.$inferSelect;

function signPass(row: Pick<RequestRow, 'id' | 'accessNonce'>): string {
    return createHmac('sha256', getTicketsSecret()).update(`access-pass:${row.id}:${row.accessNonce}`).digest('base64url');
}

export function buildAccessPass(row: Pick<RequestRow, 'id' | 'accessNonce'>): string {
    return `${row.id}.${signPass(row)}`;
}

export async function requestEventAccess(slug: string, input: { ticketTypeId: string; fullName: string; email: string; message?: string; quantity?: number }): Promise<{ ok: true; status: string }> {
    const [row] = await db.select({ event: ticketEvents, type: ticketTypes }).from(ticketTypes)
        .innerJoin(ticketEvents, eq(ticketEvents.id, ticketTypes.eventId))
        .where(and(eq(ticketEvents.slug, slug.trim().toLowerCase()), eq(ticketTypes.id, input.ticketTypeId), eq(ticketEvents.status, 'published'), eq(ticketTypes.isActive, true)));
    if (!row || !row.type.requiresApproval) throw new TicketDomainError('Esta entrada no requiere solicitud.', 'APPROVAL_NOT_REQUIRED', 404);
    const quantity = Math.min(input.quantity ?? 1, row.type.maxPerOrder);
    // Repetir la solicitud no revela si ya fue aprobada: la respuesta llega por correo.
    await db.insert(ticketAccessRequests).values({
        accountId: row.event.accountId, eventId: row.event.id, ticketTypeId: row.type.id,
        fullName: input.fullName.trim(), email: input.email.trim().toLowerCase(), message: input.message?.trim() ?? '',
        quantity, accessNonce: generateOpaqueToken(24),
    }).onConflictDoNothing();
    return { ok: true, status: 'pending' };
}

export async function listAccessRequests(accountId: string, eventId: string): Promise<TicketAccessRequestView[]> {
    const rows = await db.select({ request: ticketAccessRequests, typeName: ticketTypes.name }).from(ticketAccessRequests)
        .innerJoin(ticketTypes, eq(ticketTypes.id, ticketAccessRequests.ticketTypeId))
        .where(and(eq(ticketAccessRequests.accountId, accountId), eq(ticketAccessRequests.eventId, eventId)))
        .orderBy(desc(ticketAccessRequests.createdAt)).limit(500);
    return rows.map(({ request, typeName }) => ({
        id: request.id, eventId: request.eventId, ticketTypeName: typeName, fullName: request.fullName, email: request.email,
        message: request.message, quantity: request.quantity, status: request.status as TicketAccessRequestView['status'], createdAt: request.createdAt.toISOString(),
    }));
}

export async function resolveAccessRequests(input: { accountId: string; actorUserId: string; eventId: string; ids: string[]; approve: boolean }): Promise<{ ok: true; updated: number }> {
    const rows = await db.update(ticketAccessRequests).set({ status: input.approve ? 'approved' : 'rejected', resolvedAt: new Date() })
        .where(and(
            eq(ticketAccessRequests.accountId, input.accountId), eq(ticketAccessRequests.eventId, input.eventId),
            inArray(ticketAccessRequests.id, input.ids), eq(ticketAccessRequests.status, 'pending'),
        )).returning();
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.id, input.eventId));
    for (const row of event ? rows : []) {
        const url = `${resolveTicketsAppOrigin()}/evento/${event!.slug}`;
        await sendTicketsMail({
            to: row.email,
            subject: input.approve ? `Tu solicitud para ${event!.title} fue aprobada` : `Tu solicitud para ${event!.title}`,
            headline: input.approve ? '¡Tienes un lugar!' : 'No pudimos confirmar tu lugar',
            body: input.approve
                ? `Hola ${row.fullName}, el organizador aprobó tu solicitud para ${event!.title}.\n\nUsa el botón para completar tu entrada. El enlace es personal y sirve una sola vez.`
                : `Hola ${row.fullName}, esta vez el organizador no pudo aprobar tu solicitud para ${event!.title}.`,
            buttonLabel: input.approve ? 'Completar mi entrada' : 'Ver el evento',
            actionUrl: input.approve ? `${url}?pase=${encodeURIComponent(buildAccessPass(row))}` : url,
        });
    }
    await logTicketAudit({
        accountId: input.accountId, eventId: input.eventId, actorUserId: input.actorUserId,
        entityType: 'access_request', entityId: input.eventId, action: input.approve ? 'approve' : 'reject', metadata: { count: rows.length },
    });
    return { ok: true, updated: rows.length };
}

/** Consume el pase dentro de la compra. Si la orden vence, el pase vuelve a servir. */
export async function useAccessPassTx(tx: any, input: { eventId: string; orderId: string; pass?: string | null; items: Array<{ ticketTypeId: string; quantity: number }> }): Promise<void> {
    if (input.items.length === 0) return;
    const [id, signature] = (input.pass ?? '').split('.');
    const [row]: RequestRow[] = id && /^[0-9a-f-]{36}$/i.test(id)
        ? await tx.select().from(ticketAccessRequests).where(and(eq(ticketAccessRequests.id, id), eq(ticketAccessRequests.eventId, input.eventId))).for('update')
        : [];
    const a = Buffer.from(row ? signPass(row) : '');
    const b = Buffer.from(signature ?? '');
    if (!row || a.length !== b.length || !timingSafeEqual(a, b) || row.status !== 'approved') {
        throw new TicketDomainError('Esta entrada necesita la aprobación del organizador. Envía tu solicitud primero.', 'APPROVAL_REQUIRED', 403);
    }
    const [only] = input.items;
    if (input.items.length > 1 || only!.ticketTypeId !== row.ticketTypeId || only!.quantity > row.quantity) {
        throw new TicketDomainError(`Tu aprobación es para ${row.quantity} entrada(s) del tipo solicitado.`, 'APPROVAL_MISMATCH', 400);
    }
    await tx.update(ticketAccessRequests).set({ status: 'used', orderId: input.orderId }).where(eq(ticketAccessRequests.id, row.id));
}

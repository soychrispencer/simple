import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { ticketEvents, ticketQueueEntries } from '../../db/schema/tickets.js';
import { resolveEventSettings } from './pricing.js';
import { generateOpaqueToken, hashOpaqueToken, TicketDomainError } from './utils.js';
import type { TicketEventSettings, TicketQueueStatus } from '@simple/types';

/** Tiempo para comprar una vez que toca el turno. */
const TURN_MINUTES = 10;
/** Quien cierra la página pierde su lugar pasado este tiempo. */
const WAITING_TIMEOUT_SECONDS = 90;

/** Entra a la fila virtual o consulta el turno. El orden es por llegada. */
export async function pollEventQueue(slug: string, token?: string | null): Promise<TicketQueueStatus> {
    const [event] = await db.select().from(ticketEvents).where(eq(ticketEvents.slug, slug.trim().toLowerCase()));
    if (!event) throw new TicketDomainError('Evento no encontrado.', 'EVENT_NOT_FOUND', 404);
    const settings = resolveEventSettings(event.settings);
    if (!settings.queueEnabled) return { ok: true, token: '', status: 'admitted', ahead: 0, admittedUntil: null };

    return db.transaction(async (tx) => {
        // Un solo reparto de turnos a la vez por evento.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`st-queue:${event.id}`}))`);
        const now = new Date();
        await tx.update(ticketQueueEntries).set({ status: 'done' })
            .where(and(eq(ticketQueueEntries.eventId, event.id), eq(ticketQueueEntries.status, 'admitted'), lt(ticketQueueEntries.admittedUntil, now)));
        await tx.update(ticketQueueEntries).set({ status: 'done' }).where(and(
            eq(ticketQueueEntries.eventId, event.id),
            eq(ticketQueueEntries.status, 'waiting'),
            lt(ticketQueueEntries.lastSeenAt, new Date(now.getTime() - WAITING_TIMEOUT_SECONDS * 1000)),
            ...(token ? [sql`${ticketQueueEntries.tokenHash} <> ${hashOpaqueToken(token)}`] : []),
        ));

        let raw = token ?? '';
        let [mine] = raw ? await tx.update(ticketQueueEntries).set({ lastSeenAt: now })
            .where(and(eq(ticketQueueEntries.eventId, event.id), eq(ticketQueueEntries.tokenHash, hashOpaqueToken(raw)))).returning() : [];
        if (!mine || mine.status === 'done') {
            raw = generateOpaqueToken(24);
            [mine] = await tx.insert(ticketQueueEntries).values({ eventId: event.id, tokenHash: hashOpaqueToken(raw) }).returning();
        }

        const [active] = await tx.select({ count: sql<number>`COUNT(*)::int` }).from(ticketQueueEntries)
            .where(and(eq(ticketQueueEntries.eventId, event.id), eq(ticketQueueEntries.status, 'admitted')));
        const free = Math.max(0, settings.queueMaxActive - (active?.count ?? 0));
        const admittedUntil = new Date(now.getTime() + TURN_MINUTES * 60_000);
        if (free > 0) {
            const next = await tx.select({ id: ticketQueueEntries.id }).from(ticketQueueEntries)
                .where(and(eq(ticketQueueEntries.eventId, event.id), eq(ticketQueueEntries.status, 'waiting')))
                .orderBy(asc(ticketQueueEntries.position)).limit(free);
            for (const row of next) {
                const [admitted] = await tx.update(ticketQueueEntries).set({ status: 'admitted', admittedUntil }).where(eq(ticketQueueEntries.id, row.id)).returning();
                if (row.id === mine!.id) mine = admitted;
            }
        }
        if (mine!.status === 'admitted') {
            return { ok: true as const, token: raw, status: 'admitted' as const, ahead: 0, admittedUntil: mine!.admittedUntil?.toISOString() ?? null };
        }
        const [ahead] = await tx.select({ count: sql<number>`COUNT(*)::int` }).from(ticketQueueEntries).where(and(
            eq(ticketQueueEntries.eventId, event.id), eq(ticketQueueEntries.status, 'waiting'), lt(ticketQueueEntries.position, mine!.position),
        ));
        return { ok: true as const, token: raw, status: 'waiting' as const, ahead: ahead?.count ?? 0, admittedUntil: null };
    });
}

export async function assertQueueTurn(eventId: string, settings: TicketEventSettings, token?: string | null): Promise<void> {
    if (!settings.queueEnabled) return;
    const [entry] = token ? await db.select().from(ticketQueueEntries)
        .where(and(eq(ticketQueueEntries.eventId, eventId), eq(ticketQueueEntries.tokenHash, hashOpaqueToken(token)))) : [];
    if (entry?.status !== 'admitted' || !entry.admittedUntil || entry.admittedUntil <= new Date()) {
        throw new TicketDomainError('Tu turno en la fila terminó. Vuelve a entrar para continuar.', 'QUEUE_TURN_REQUIRED', 409);
    }
}

export async function finishQueueTurn(eventId: string, token?: string | null): Promise<void> {
    if (!token) return;
    await db.update(ticketQueueEntries).set({ status: 'done' })
        .where(and(eq(ticketQueueEntries.eventId, eventId), eq(ticketQueueEntries.tokenHash, hashOpaqueToken(token))));
}

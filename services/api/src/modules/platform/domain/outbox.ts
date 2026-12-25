import { and, asc, isNull, lte, or, sql } from 'drizzle-orm';
import { platformOutbox, platformProcessedEvents } from '../../../db/schema/platform-domain.js';
import type { DomainEventEnvelope } from './events.js';

/**
 * Escribe eventos en el outbox **dentro de la transacción del command**.
 * Si la transacción se revierte, el evento no existe.
 */
export async function writeOutbox(tx: any, events: readonly DomainEventEnvelope[]): Promise<void> {
    if (events.length === 0) return;
    await tx.insert(platformOutbox).values(events.map((event) => ({
        eventId: event.id,
        type: event.type,
        version: event.version,
        occurredAt: event.occurredAt,
        vertical: event.vertical,
        businessId: event.businessId,
        locationId: event.locationId,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        actorType: event.actor.type,
        actorId: event.actor.id ?? null,
        correlationId: event.correlationId,
        causationId: event.causationId,
        payload: event.payload as Record<string, unknown>,
    })));
}

export type OutboxRow = typeof platformOutbox.$inferSelect;

export function rowToEnvelope(row: OutboxRow): DomainEventEnvelope {
    const actor = row.actorType === 'user' && row.actorId
        ? { type: 'user' as const, id: row.actorId }
        : row.actorType === 'public'
            ? { type: 'public' as const }
            : { type: 'system' as const };
    return {
        id: row.eventId,
        type: row.type,
        version: row.version,
        occurredAt: row.occurredAt,
        vertical: row.vertical,
        businessId: row.businessId,
        locationId: row.locationId,
        aggregateType: row.aggregateType,
        aggregateId: row.aggregateId,
        actor,
        correlationId: row.correlationId,
        causationId: row.causationId,
        payload: row.payload,
    };
}

/**
 * Consumidor idempotente. `name` es estable: identifica qué eventos ya procesó.
 * Debe aceptar las versiones vigentes (N y N-1 durante una transición).
 */
export type OutboxHandler = {
    name: string;
    accepts: (event: DomainEventEnvelope) => boolean;
    handle: (event: DomainEventEnvelope, tx: any) => Promise<void>;
};

export type PublishBatchResult = { processed: number; failed: number };

const MAX_BACKOFF_MS = 5 * 60_000;

export function nextBackoffMs(attempts: number): number {
    return Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.max(0, attempts - 1));
}

/**
 * Procesa un lote de eventos pendientes. Cada evento se toma con
 * `FOR UPDATE SKIP LOCKED` (varias réplicas no compiten) y cada handler corre en
 * la misma transacción que su marca en `platform_processed_events`: o se aplica
 * y se registra, o ninguna de las dos cosas. Una reentrega no duplica efectos.
 */
export async function publishOutboxBatch(
    db: any,
    handlers: readonly OutboxHandler[],
    options: { batchSize?: number; now?: () => Date; onError?: (event: DomainEventEnvelope, handler: string, error: unknown) => void } = {},
): Promise<PublishBatchResult> {
    const batchSize = options.batchSize ?? 50;
    const now = options.now ?? (() => new Date());
    let processed = 0;
    let failed = 0;

    for (let i = 0; i < batchSize; i += 1) {
        const outcome: 'empty' | 'ok' | 'failed' = await db.transaction(async (tx: any) => {
            const [row] = await tx.select().from(platformOutbox)
                .where(and(
                    isNull(platformOutbox.publishedAt),
                    or(isNull(platformOutbox.nextAttemptAt), lte(platformOutbox.nextAttemptAt, now())),
                ))
                .orderBy(asc(platformOutbox.seq))
                .limit(1)
                .for('update', { skipLocked: true });
            if (!row) return 'empty';

            const event = rowToEnvelope(row as OutboxRow);
            let handlerError: { handler: string; error: unknown } | null = null;

            for (const handler of handlers) {
                if (!handler.accepts(event)) continue;
                try {
                    await tx.transaction(async (savepoint: any) => {
                        const inserted = await savepoint.insert(platformProcessedEvents)
                            .values({ eventId: event.id, handlerName: handler.name })
                            .onConflictDoNothing()
                            .returning({ eventId: platformProcessedEvents.eventId });
                        if (inserted.length === 0) return; // ya procesado por este handler
                        await handler.handle(event, savepoint);
                    });
                } catch (error) {
                    handlerError = { handler: handler.name, error };
                    options.onError?.(event, handler.name, error);
                    break;
                }
            }

            if (handlerError) {
                const attempts = (row.attempts ?? 0) + 1;
                const message = handlerError.error instanceof Error ? handlerError.error.message : String(handlerError.error);
                await tx.update(platformOutbox)
                    .set({
                        attempts,
                        lastError: `${handlerError.handler}: ${message}`.slice(0, 2000),
                        nextAttemptAt: new Date(now().getTime() + nextBackoffMs(attempts)),
                    })
                    .where(sql`${platformOutbox.seq} = ${row.seq}`);
                return 'failed';
            }

            await tx.update(platformOutbox)
                .set({ publishedAt: now(), lastError: null, nextAttemptAt: null })
                .where(sql`${platformOutbox.seq} = ${row.seq}`);
            return 'ok';
        });

        if (outcome === 'empty') break;
        if (outcome === 'ok') processed += 1;
        else failed += 1;
    }

    return { processed, failed };
}

export type OutboxPublisher = { stop: () => void; kick: () => void };

/**
 * Bucle de publicación (polling corto, ADR-005/018). `kick()` adelanta el
 * siguiente ciclo justo después de un commit para que las reacciones lleguen rápido.
 */
export function startOutboxPublisher(
    db: any,
    handlers: readonly OutboxHandler[],
    options: { intervalMs?: number; log?: (message: string, error?: unknown) => void } = {},
): OutboxPublisher {
    const intervalMs = options.intervalMs ?? 1000;
    const log = options.log ?? ((message: string, error?: unknown) => console.error(message, error));
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = (delay: number) => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(tick, delay);
        timer.unref?.();
    };

    async function tick() {
        if (stopped || running) return;
        running = true;
        try {
            const result = await publishOutboxBatch(db, handlers, {
                onError: (event, handler, error) => log(`[outbox] ${handler} falló con ${event.type} (${event.id})`, error),
            });
            running = false;
            schedule(result.processed > 0 ? 0 : intervalMs);
        } catch (error) {
            running = false;
            log('[outbox] ciclo de publicación falló', error);
            schedule(intervalMs * 5);
        }
    }

    schedule(intervalMs);
    return {
        stop: () => {
            stopped = true;
            if (timer) clearTimeout(timer);
        },
        kick: () => {
            if (!running) schedule(0);
        },
    };
}

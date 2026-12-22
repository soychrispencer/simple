import { startOutboxPublisher, type OutboxHandler, type OutboxPublisher } from '../platform/domain/outbox.js';
import { restoPushHandler } from './guest/devices.js';
import { restoRealtimeFanoutHandler } from './reactions/realtime.js';
import { restoTimelineHandler } from './reactions/timeline.js';

/** Consumidores registrados del outbox. Cada uno es idempotente por `name`. */
export const PLATFORM_OUTBOX_HANDLERS: readonly OutboxHandler[] = [restoRealtimeFanoutHandler, restoTimelineHandler];

let publisher: OutboxPublisher | null = null;

export function startPlatformOutbox(db: any): void {
    if (publisher) return;
    if (process.env.PLATFORM_OUTBOX_PUBLISHER === 'false') {
        console.info('[outbox] publicador desactivado (PLATFORM_OUTBOX_PUBLISHER=false)');
        return;
    }
    publisher = startOutboxPublisher(db, [...PLATFORM_OUTBOX_HANDLERS, restoPushHandler(db)], {
        intervalMs: Number(process.env.PLATFORM_OUTBOX_INTERVAL_MS) || 1000,
    });
    console.info('[outbox] publicador iniciado');
}

/** Adelanta la publicación tras un commit (no espera el siguiente intervalo). */
export function kickPlatformOutbox(): void {
    publisher?.kick();
}

export function stopPlatformOutbox(): void {
    publisher?.stop();
    publisher = null;
}

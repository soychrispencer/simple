import { EventEmitter } from 'node:events';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import type { OutboxHandler } from '../../platform/domain/outbox.js';

/**
 * Fan-out en proceso (ADR-018): los eventos publicados de un local se reenvían a
 * las superficies suscritas (Pedidos, Cocina, Hoy) vía SSE. Con varias réplicas
 * de API se reemplaza por Redis pub/sub sin cambiar el dominio.
 */
export type RestoRealtimeMessage = {
    eventId: string;
    type: string;
    version: number;
    aggregateType: string;
    aggregateId: string;
    occurredAt: string;
};

const emitter = new EventEmitter();
emitter.setMaxListeners(1000);

function channel(locationId: string): string {
    return `location:${locationId}`;
}

export function subscribeLocationEvents(locationId: string, listener: (message: RestoRealtimeMessage) => void): () => void {
    const key = channel(locationId);
    emitter.on(key, listener);
    return () => emitter.off(key, listener);
}

export function locationListenerCount(locationId: string): number {
    return emitter.listenerCount(channel(locationId));
}

/** Solo metadatos: los clientes vuelven a leer por la API con sus permisos. */
export function toRealtimeMessage(event: DomainEventEnvelope): RestoRealtimeMessage {
    return {
        eventId: event.id,
        type: event.type,
        version: event.version,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        occurredAt: event.occurredAt.toISOString(),
    };
}

export const restoRealtimeFanoutHandler: OutboxHandler = {
    name: 'resto.realtime_fanout',
    accepts: (event) => event.vertical === 'resto' && Boolean(event.locationId),
    async handle(event) {
        emitter.emit(channel(event.locationId as string), toRealtimeMessage(event));
    },
};

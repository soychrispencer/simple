import type { TimelineActor, TimelineEventInput } from '@simple/utils';
import { timelineEvents } from '../../../db/schema.js';
import type { RestoOrderStatus } from '../../../db/schema/resto.js';
import type { DomainEventEnvelope } from '../../platform/domain/events.js';
import type { OutboxHandler } from '../../platform/domain/outbox.js';
import { recordTimelineEvent } from '../../platform/timeline-events.js';

/** Estado al que llega el pedido con cada evento. */
const STATUS_BY_EVENT: Record<string, RestoOrderStatus> = {
    'order.accepted': 'preparing',
    'order.recalled': 'preparing',
    'order.ready': 'ready',
    'order.served': 'served',
    'order.closed': 'closed',
    'order.cancelled': 'cancelled',
};

function timelineActor(event: DomainEventEnvelope): TimelineActor {
    if (event.actor.type === 'public') return 'client';
    return event.actor.type === 'user' ? 'team_member' : 'system';
}

/** Traduce un evento del pedido o del cobro al timeline del Core. null = no es un hecho visible. */
export function toTimelineEvent(event: DomainEventEnvelope): TimelineEventInput | null {
    const base = {
        idempotencyKey: `resto:${event.id}`,
        occurredAt: event.occurredAt,
        business: { vertical: 'resto' as const, id: event.businessId },
        // Quien pide desde el QR es anónimo: no hay persona que vincular.
        person: null,
        subject: { kind: 'resto_order' as const, id: event.aggregateId },
        actor: timelineActor(event),
    };
    const payload = event.payload as Record<string, unknown>;
    if (event.type === 'order.placed') {
        return {
            ...base,
            type: 'order.created',
            payload: {
                locationId: event.locationId,
                number: payload.number,
                channel: payload.channel,
                totalMinor: payload.totalMinor,
                currency: payload.currency,
            },
        };
    }
    if (event.type === 'delivery.status_changed') {
        return {
            ...base,
            type: 'delivery.status_changed',
            subject: { kind: 'resto_delivery', id: event.aggregateId },
            payload: { locationId: event.locationId, orderId: payload.orderId, from: payload.from, to: payload.to },
        };
    }
    const paymentType = event.type === 'payment.captured' ? 'payment.paid' : event.type === 'payment.refunded' ? 'payment.refunded' : null;
    if (paymentType) {
        return {
            ...base,
            type: paymentType,
            subject: { kind: 'resto_payment', id: event.aggregateId },
            payload: {
                locationId: event.locationId,
                orderIds: payload.orderIds,
                method: payload.method,
                amountMinor: payload.amountMinor,
                currency: payload.currency,
            },
        };
    }
    const to = STATUS_BY_EVENT[event.type];
    if (!to) return null;
    return { ...base, type: 'order.status_changed', payload: { locationId: event.locationId, from: payload.from ?? null, to } };
}

/**
 * Escribe el timeline desde el outbox y no desde el command: si falla no afecta al
 * pedido, se reintenta solo y una reentrega no lo duplica.
 */
export const restoTimelineHandler: OutboxHandler = {
    name: 'resto.timeline',
    accepts: (event) => event.vertical === 'resto' && ['order', 'payment', 'delivery'].includes(event.aggregateType),
    async handle(event, tx) {
        const input = toTimelineEvent(event);
        if (input) await recordTimelineEvent(tx, timelineEvents, input);
    },
};

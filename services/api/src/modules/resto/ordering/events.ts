import { z } from 'zod';
import { RESTO_ORDER_STATUSES } from '../../../db/schema/resto.js';
import { defineEvent } from '../../platform/domain/events.js';

/** Catálogo de eventos de mesas y pedidos. Ver docs/SIMPLERESTO_DOMAIN.md §4. */
const version = z.number().int().positive();
const changes = z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() }));

export const tableCreatedV1 = defineEvent('table.created', 1, 'table', z.object({
    name: z.string(),
    zone: z.string().nullable(),
}));

export const tableUpdatedV1 = defineEvent('table.updated', 1, 'table', z.object({ changes, version }));

export const tableArchivedV1 = defineEvent('table.archived', 1, 'table', z.object({ version }));

/** Se cambió el token del QR: los QR impresos antes dejan de funcionar. */
export const tableQrRegeneratedV1 = defineEvent('table.qr_regenerated', 1, 'table', z.object({ version }));

/** Estado del que venía el pedido. Opcional: los eventos de la Fase 3 no lo traían. */
const from = z.enum(RESTO_ORDER_STATUSES).optional();

export const orderPlacedV1 = defineEvent('order.placed', 1, 'order', z.object({
    number: z.number().int().positive(),
    channel: z.enum(['table', 'delivery', 'counter', 'takeaway']),
    tableId: z.string().nullable(),
    itemCount: z.number().int().positive(),
    totalMinor: z.number().int().min(0),
    currency: z.string().length(3),
}));

/** El local tomó el pedido (pasa a preparación). */
export const orderAcceptedV1 = defineEvent('order.accepted', 1, 'order', z.object({ version, from }));

/** La cocina terminó el pedido. */
export const orderReadyV1 = defineEvent('order.ready', 1, 'order', z.object({ version, from }));

/** Se había marcado listo por error y vuelve a preparación. */
export const orderRecalledV1 = defineEvent('order.recalled', 1, 'order', z.object({ version, from }));

/** El pedido llegó a la mesa. */
export const orderServedV1 = defineEvent('order.served', 1, 'order', z.object({ version, from }));

/** Cerrado por el equipo; en Fase 3 el cobro ocurre fuera de SimpleResto. */
export const orderClosedV1 = defineEvent('order.closed', 1, 'order', z.object({ version, from }));

/** Alguien marchó un tiempo que esperaba: la cocina ya puede prepararlo. */
export const orderFiredV1 = defineEvent('order.fired', 1, 'order', z.object({ version, course: z.number().int().positive() }));

/** Una estación avanzó con su parte. */
export const orderProgressedV1 = defineEvent('order.progressed', 1, 'order', z.object({ version, station: z.string().nullable(), step: z.enum(['start', 'ready', 'undo']) }));

export const orderDiscountedV1 = defineEvent('order.discounted', 1, 'order', z.object({
    version,
    discountMinor: z.number().int().min(0),
    totalMinor: z.number().int().min(0),
    currency: z.string().length(3),
    reason: z.string().nullable(),
    /** Quien administra y lo autorizó con su clave. */
    approvedBy: z.string().uuid().optional(),
}));

/** El pedido pasó a otra mesa: cambio de lugar o mesas que se unen. */
export const orderMovedV1 = defineEvent('order.moved', 1, 'order', z.object({ version, fromTableId: z.string(), toTableId: z.string() }));

export const orderCancelledV1 = defineEvent('order.cancelled', 1, 'order', z.object({
    version,
    from,
    reason: z.string().nullable(),
    /** Quien administra y lo autorizó con su clave. */
    approvedBy: z.string().uuid().optional(),
}));

/** Cambió lo que sabe la app de delivery de este pedido. */
export const orderChannelUpdatedV1 = defineEvent('order.channel_updated', 1, 'order', z.object({ provider: z.string(), state: z.string() }));

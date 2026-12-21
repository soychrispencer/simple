import { z } from 'zod';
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

export const orderPlacedV1 = defineEvent('order.placed', 1, 'order', z.object({
    number: z.number().int().positive(),
    channel: z.enum(['table']),
    tableId: z.string().nullable(),
    itemCount: z.number().int().positive(),
    totalMinor: z.number().int().min(0),
    currency: z.string().length(3),
}));

/** El local tomó el pedido (pasa a preparación). */
export const orderAcceptedV1 = defineEvent('order.accepted', 1, 'order', z.object({ version }));

/** Cerrado por el equipo; en Fase 3 el cobro ocurre fuera de SimpleResto. */
export const orderClosedV1 = defineEvent('order.closed', 1, 'order', z.object({ version }));

export const orderCancelledV1 = defineEvent('order.cancelled', 1, 'order', z.object({
    version,
    reason: z.string().nullable(),
}));

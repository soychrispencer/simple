import { z } from 'zod';
import { RESTO_PAYMENT_METHODS } from '../../../db/schema/resto.js';
import { defineEvent } from '../../platform/domain/events.js';

/** Catálogo de eventos de caja y cobros. Ver docs/SIMPLERESTO_DOMAIN.md §4. */
const amount = z.number().int().min(0);
const currency = z.string().length(3);
const method = z.enum(RESTO_PAYMENT_METHODS);
const orderIds = z.array(z.string()).min(1);

export const shiftOpenedV1 = defineEvent('shift.opened', 1, 'shift', z.object({ openingFloatMinor: amount, currency }));

export const shiftClosedV1 = defineEvent('shift.closed', 1, 'shift', z.object({
    expectedCashMinor: z.number().int(),
    countedCashMinor: amount,
    differenceMinor: z.number().int(),
    currency,
}));

export const cashMovementRecordedV1 = defineEvent('cash_movement.recorded', 1, 'shift', z.object({
    movementId: z.string(),
    kind: z.enum(['in', 'out']),
    amountMinor: amount,
    currency,
}));

/** Se creó un enlace de Mercado Pago; todavía no hay dinero. */
export const paymentRequestedV1 = defineEvent('payment.requested', 1, 'payment', z.object({ orderIds, amountMinor: amount, tipMinor: amount.optional(), currency }));

export const paymentCapturedV1 = defineEvent('payment.captured', 1, 'payment', z.object({
    orderIds,
    method,
    amountMinor: amount,
    /** Opcional: los eventos de la Fase 5 no la traían. */
    tipMinor: amount.optional(),
    currency,
    shiftId: z.string().nullable(),
    /** Llegó por algo ya pagado o anulado: hay que revisarlo. */
    needsReview: z.boolean(),
}));

export const paymentRefundedV1 = defineEvent('payment.refunded', 1, 'payment', z.object({
    orderIds,
    method,
    amountMinor: amount,
    tipMinor: amount.optional(),
    currency,
    reason: z.string().nullable(),
    /** Quien administra y lo autorizó con su clave. */
    approvedBy: z.string().uuid().optional(),
}));

/** El enlace dejó de valer (se cobró de otra forma o se anuló un pedido). */
export const paymentLinkCancelledV1 = defineEvent('payment.link_cancelled', 1, 'payment', z.object({ orderIds }));

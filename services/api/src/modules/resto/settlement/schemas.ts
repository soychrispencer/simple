import { z } from 'zod';

const amount = z.number().int('Usa un monto entero.').min(0, 'El monto no puede ser negativo.').max(2_000_000_000, 'El monto es demasiado alto.');
const optionalText = (max: number) => z.string().trim().max(max, `Usa hasta ${max} caracteres.`).nullable().optional()
    .transform((value) => (value ? value : null));
/** Pedidos de una misma cuenta. El monto lo calcula el servidor con ellos. */
const orderIds = z.array(z.string().uuid()).min(1, 'Elige al menos un pedido.').max(50, 'Hasta 50 pedidos por cobro.')
    .transform((ids) => [...new Set(ids)].sort());

export const openShiftSchema = z.object({ openingFloatMinor: amount });
export type OpenShiftInput = z.infer<typeof openShiftSchema>;

export const closeShiftSchema = z.object({ countedCashMinor: amount, note: optionalText(280) });
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;

export const cashMovementSchema = z.object({
    kind: z.enum(['in', 'out']),
    amountMinor: amount.min(1, 'Escribe un monto mayor que cero.'),
    reason: z.string().trim().min(1, 'Escribe el motivo.').max(120, 'Usa hasta 120 caracteres.'),
});
export type CashMovementInput = z.infer<typeof cashMovementSchema>;

/** Cobro hecho en el mostrador. Mercado Pago tiene su propio flujo (enlace). */
export const capturePaymentSchema = z.object({
    orderIds,
    method: z.enum(['cash', 'card_manual', 'other']),
    /** Solo efectivo: cuánto entregó el cliente, para calcular el vuelto. */
    receivedMinor: amount.nullable().optional().transform((value) => value ?? null),
});
export type CapturePaymentInput = z.infer<typeof capturePaymentSchema>;

export const paymentLinkSchema = z.object({ orderIds });
export type PaymentLinkInput = z.infer<typeof paymentLinkSchema>;

export const refundPaymentSchema = z.object({ reason: optionalText(200) });
export type RefundPaymentInput = z.infer<typeof refundPaymentSchema>;

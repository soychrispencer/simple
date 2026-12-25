import { z } from 'zod';

const amount = z.number().int('Usa un monto entero.').min(0, 'El monto no puede ser negativo.').max(2_000_000_000, 'El monto es demasiado alto.');
const optionalText = (max: number) => z.string().trim().max(max, `Usa hasta ${max} caracteres.`).nullable().optional()
    .transform((value) => (value ? value : null));
/** Pedidos de una misma cuenta. El monto lo calcula el servidor con ellos. */
const orderIds = z.array(z.string().uuid()).min(1, 'Elige al menos un pedido.').max(50, 'Hasta 50 pedidos por cobro.')
    .transform((ids) => [...new Set(ids)].sort());

/** Dividir la cuenta. Sin esto se cobra todo lo que falta. El monto lo decide el servidor. */
const split = z.discriminatedUnion('kind', [
    /** Entre cuántas personas se reparte lo que falta. */
    z.object({ kind: z.literal('people'), parts: z.number().int().min(1, 'Mínimo 1 persona.').max(50, 'Hasta 50 personas.') }),
    z.object({ kind: z.literal('amount'), amountMinor: amount.min(1, 'Escribe un monto mayor que cero.') }),
    z.object({
        kind: z.literal('items'),
        items: z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().min(1).max(50) }))
            .min(1, 'Elige al menos un producto.').max(200)
            .refine((items) => new Set(items.map((item) => item.itemId)).size === items.length, 'Hay un producto repetido.'),
    }),
]).nullable().optional().transform((value) => value ?? null);
export type SplitInput = { kind: 'people'; parts: number } | { kind: 'amount'; amountMinor: number } | { kind: 'items'; items: Array<{ itemId: string; quantity: number }> };

/** Lo común a cobrar en persona o con enlace. */
const chargeFields = {
    orderIds,
    split,
    /** Voluntaria: la decide el cliente y va aparte de la venta. */
    tipMinor: amount.default(0),
    /** Lo que vio quien cobra, sin propina: si la cuenta cambió, no se cobra otra cosa. */
    expectedAmountMinor: amount.nullable().optional().transform((value) => value ?? null),
};
export type ChargeInput = { orderIds: string[]; split: SplitInput | null; tipMinor: number; expectedAmountMinor: number | null };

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
    ...chargeFields,
    method: z.enum(['cash', 'card_manual', 'other', 'gift_card', 'customer_credit']),
    giftCardCode: z.string().trim().max(30).nullable().optional().transform((value) => value || null),
    /** Solo a cuenta: el cliente que queda debiendo. */
    customerId: z.string().uuid().nullable().optional().transform((value) => value ?? null),
    /** Solo efectivo: cuánto entregó el cliente, para calcular el vuelto. */
    receivedMinor: amount.nullable().optional().transform((value) => value ?? null),
});
export type CapturePaymentInput = z.infer<typeof capturePaymentSchema>;

export const paymentLinkSchema = z.object(chargeFields);
export const terminalChargeSchema = z.object({ ...chargeFields, terminalId: z.string().trim().min(1).max(80) });
export type PaymentLinkInput = z.infer<typeof paymentLinkSchema>;

export const refundPaymentSchema = z.object({ reason: optionalText(200) });
export type RefundPaymentInput = z.infer<typeof refundPaymentSchema>;

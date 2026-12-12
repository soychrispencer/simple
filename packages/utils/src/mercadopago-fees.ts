/**
 * Comisión de Mercado Pago Chile por cobros online (Checkout), según mercadopago.cl/mp/check-out.
 * La cobra Mercado Pago, no Simple. Es una estimación: la tarifa final depende del plazo de
 * liberación que el profesional eligió en su cuenta de Mercado Pago.
 */
export type MercadoPagoReleasePlan = 'instant' | 'days10';

export const MERCADO_PAGO_FEE_RATES: Record<MercadoPagoReleasePlan, number> = {
    instant: 0.0319,
    days10: 0.0289,
};

export const MERCADO_PAGO_FEE_LABELS: Record<MercadoPagoReleasePlan, string> = {
    instant: '3,19% + IVA si recibes el dinero al instante',
    days10: '2,89% + IVA si lo recibes a los 10 días',
};

const IVA = 0.19;

/** Comisión estimada (con IVA) y lo que recibe el profesional de un cobro bruto. */
export function mercadoPagoFeeEstimate(gross: number, plan: MercadoPagoReleasePlan = 'instant'): {
    gross: number;
    fee: number;
    net: number;
} {
    const amount = Math.max(0, Math.round(gross));
    const fee = Math.round(amount * MERCADO_PAGO_FEE_RATES[plan] * (1 + IVA));
    return { gross: amount, fee, net: amount - fee };
}

/**
 * Comisión de cada medio de pago, para mostrarla con transparencia.
 * SimpleFans cobra 0% en todos: lo que aparece aquí lo cobra el medio de pago, no nosotros.
 * La tasa de Mercado Pago es aproximada: varía según el país, la cuenta y el plazo de liberación.
 */
export type PaymentMethodFeeId = 'bank_transfer' | 'mercadopago' | 'payment_link' | 'usdc_direct';

export type PaymentMethodFee = {
    /** Texto corto para la etiqueta: "0% de comisión", "≈3,9% de comisión". */
    badge: string;
    /** Quién cobra esa comisión, en lenguaje simple. */
    detail: string;
    /** free: el creador recibe el 100% · gateway: el medio descuenta su comisión. */
    tone: 'free' | 'gateway';
};

export const PAYMENT_METHOD_FEES: Record<PaymentMethodFeeId, PaymentMethodFee> = {
    bank_transfer: { badge: '0% de comisión', detail: 'Recibes el 100%', tone: 'free' },
    usdc_direct: { badge: '≈0% de comisión', detail: 'Solo el costo de red (centavos)', tone: 'free' },
    mercadopago: { badge: '≈3,9% de comisión', detail: 'Lo cobra Mercado Pago, no SimpleFans', tone: 'gateway' },
    payment_link: { badge: 'Comisión según proveedor', detail: 'Lo cobra tu proveedor, no SimpleFans', tone: 'gateway' },
};

/** Versión para el fan que paga: habla del creador en tercera persona. */
export const PAYMENT_METHOD_FEES_FOR_FAN: Record<PaymentMethodFeeId, PaymentMethodFee> = {
    bank_transfer: { badge: '0% de comisión', detail: 'El creador recibe el 100%', tone: 'free' },
    usdc_direct: { badge: '≈0% de comisión', detail: 'Solo el costo de red (centavos)', tone: 'free' },
    mercadopago: { badge: '≈3,9% de comisión', detail: 'Lo cobra Mercado Pago, no SimpleFans', tone: 'gateway' },
    payment_link: { badge: 'Comisión según proveedor', detail: 'Lo cobra el proveedor del link, no SimpleFans', tone: 'gateway' },
};

export function isPaymentMethodFeeId(id: string): id is PaymentMethodFeeId {
    return id in PAYMENT_METHOD_FEES;
}

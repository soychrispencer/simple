/**
 * Con pago anticipado, ¿el cliente tiene cómo pagar? Efectivo no cuenta: se paga en la consulta.
 * Sigue la misma regla que la página de reservas.
 */
export function hasAdvancePaymentMethod(value: {
    mpConnected?: boolean;
    acceptsMp: boolean;
    acceptsPaymentLink?: boolean | null;
    paymentLinkUrl?: string | null;
    acceptsTransfer?: boolean | null;
    bankTransferData?: object | null;
    advancePaymentInstructions?: string | null;
}): boolean {
    const hasBankData = Object.values(value.bankTransferData ?? {}).some((field) => String(field ?? '').trim());
    return Boolean(value.mpConnected && value.acceptsMp)
        || Boolean(value.acceptsPaymentLink && value.paymentLinkUrl?.trim())
        || Boolean(value.acceptsTransfer && hasBankData)
        || Boolean(value.advancePaymentInstructions?.trim());
}

/**
 * Con pago anticipado, la cita queda «por confirmar» hasta que se registra el pago.
 * Al registrarlo se confirma sola, salvo que el profesional apruebe las citas a mano.
 */
export function statusPatchAfterPayment(
    appointment: { status: string; paymentStatus: string },
    nextPaymentStatus: string,
    confirmationMode: string | null | undefined,
): { status?: 'confirmed' } {
    const settled = appointment.paymentStatus === 'pending' && nextPaymentStatus !== 'pending';
    return settled && appointment.status === 'pending' && confirmationMode !== 'manual'
        ? { status: 'confirmed' }
        : {};
}

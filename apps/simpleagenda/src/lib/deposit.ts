/**
 * Seña al reservar: mismo cálculo que la API (advanceAmountFor). Si la seña no es
 * menor que el precio, se pide el total.
 */

export type DepositPolicy = 'forfeit' | 'credit' | 'refund';

export const DEPOSIT_POLICY_LABELS: Record<DepositPolicy, string> = {
    forfeit: 'La seña no se devuelve',
    credit: 'La seña queda como abono para otra cita',
    refund: 'La seña se devuelve',
};

export function depositAmountFor(
    config: { advancePaymentMode?: string | null; depositType?: string | null; depositValue?: number | null } | null | undefined,
    price: number,
): { amount: number; isDeposit: boolean } {
    if (!Number.isFinite(price) || price <= 0) return { amount: 0, isDeposit: false };
    if (!config || config.advancePaymentMode !== 'deposit') return { amount: price, isDeposit: false };
    const value = Math.max(0, Number(config.depositValue ?? 0));
    const raw = config.depositType === 'fixed' ? value : Math.round((price * Math.min(value, 100)) / 100);
    const deposit = Math.min(Math.round(raw), price);
    if (deposit <= 0 || deposit >= price) return { amount: price, isDeposit: false };
    return { amount: deposit, isDeposit: true };
}

/** Frase de la regla para mostrarle a quien reserva. */
export function depositPolicySentence(policy: DepositPolicy | string | null | undefined, cancellationHours: number): string {
    const when = `Si no llegas o cancelas con menos de ${cancellationHours} h de aviso`;
    if (policy === 'refund') return `${when}, la seña se devuelve.`;
    if (policy === 'credit') return `${when}, la seña queda como abono para otra cita.`;
    return `${when}, la seña no se devuelve.`;
}

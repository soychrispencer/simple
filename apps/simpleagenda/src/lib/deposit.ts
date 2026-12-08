import { agendaNoShowPolicySentence } from '@simple/utils';

/**
 * Abono al reservar: mismo cálculo que la API (advanceAmountFor). Si el abono no es
 * menor que el precio, se pide el total.
 */

export type DepositPolicy = 'forfeit' | 'credit' | 'refund';

export const DEPOSIT_POLICY_LABELS: Record<DepositPolicy, string> = {
    forfeit: 'El abono no se devuelve',
    credit: 'El abono queda como saldo a favor para otra cita',
    refund: 'El abono se devuelve',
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
    return agendaNoShowPolicySentence(policy, cancellationHours);
}

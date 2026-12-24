import { formatClp } from '@simple/utils';

export type FormatMoneyOptions = {
    emptyLabel?: string;
};

/** Formato CLP unificado (panel, landing, tarjetas). */
export function formatMoney(value: number | null | undefined, options?: FormatMoneyOptions): string {
    const emptyLabel = options?.emptyLabel ?? 'Sin precio';
    if (value == null || Number.isNaN(value)) return emptyLabel;
    return formatClp(value);
}

export function formatLandingMoney(value: number | null | undefined): string {
    return formatMoney(value, { emptyLabel: 'Por confirmar' });
}

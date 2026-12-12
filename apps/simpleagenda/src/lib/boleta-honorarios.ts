/**
 * Retención de la boleta de honorarios en Chile (Ley 21.133): sube cada año
 * hasta llegar a 17 % en 2028. Se usa la tasa del año en que se pagó.
 */
const RETENTION_BY_YEAR: Record<number, number> = {
    2023: 0.13,
    2024: 0.1375,
    2025: 0.145,
    2026: 0.1525,
    2027: 0.16,
};

export function honorariosRetentionRate(year: number): number {
    if (year >= 2028) return 0.17;
    return RETENTION_BY_YEAR[year] ?? 0.13;
}

export function formatRetentionRate(rate: number): string {
    return `${(rate * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })} %`;
}

export type BoletaAmounts = { gross: number; retention: number; net: number };

/**
 * Montos de la boleta. Por defecto lo cobrado es el monto bruto (el profesional paga
 * la retención); si lo cobrado es lo que quiere recibir líquido, se calcula el bruto.
 */
export function boletaAmounts(charged: number, rate: number, chargedIsNet = false): BoletaAmounts {
    const amount = Math.max(0, Math.round(charged));
    const gross = chargedIsNet ? Math.round(amount / (1 - rate)) : amount;
    const retention = Math.round(gross * rate);
    return { gross, retention, net: gross - retention };
}

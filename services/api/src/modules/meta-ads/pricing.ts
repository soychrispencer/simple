/** Reglas de presupuesto y comisión para la publicidad que Simple publica en Meta. */

export const META_ADS_MIN_DAILY_CLP = 3_000;
export const META_ADS_MAX_DAILY_CLP = 50_000;
export const META_ADS_MIN_DAYS = 3;
export const META_ADS_MAX_DAYS = 30;
export const META_ADS_DEFAULT_FEE_PERCENT = 20;
/** IVA chileno sobre lo que se cobra (presupuesto + tarifa). */
export const META_ADS_DEFAULT_VAT_PERCENT = 19;

/** Pro, Pro+ y Negocios pagan menos por la tarifa de servicio. */
export const META_ADS_DEFAULT_PAID_PLAN_FEE_PERCENT = 10;

function readPercent(value: string | undefined, fallback: number): number {
    if (value === undefined || value.trim() === '') return fallback;
    const raw = Number(value);
    return Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw : fallback;
}

/** Tarifa de servicio: plan Gratis (o sin plan) vs. Pro, Pro+ y Negocios. */
export function metaAdsFeePercent(env: NodeJS.ProcessEnv = process.env, paidPlan = false): number {
    return paidPlan
        ? readPercent(env.META_ADS_FEE_PERCENT_PAID, META_ADS_DEFAULT_PAID_PLAN_FEE_PERCENT)
        : readPercent(env.META_ADS_FEE_PERCENT, META_ADS_DEFAULT_FEE_PERCENT);
}

export function metaAdsVatPercent(env: NodeJS.ProcessEnv = process.env): number {
    return readPercent(env.META_ADS_VAT_PERCENT, META_ADS_DEFAULT_VAT_PERCENT);
}

export type MetaAdsQuote = {
    dailyBudgetClp: number;
    durationDays: number;
    budgetClp: number;
    feeClp: number;
    vatClp: number;
    chargeClp: number;
    feePercent: number;
    vatPercent: number;
};

export function validateMetaAdsBudget(dailyBudgetClp: unknown, durationDays: unknown): { ok: true; daily: number; days: number } | { ok: false; error: string } {
    const daily = Math.round(Number(dailyBudgetClp));
    const days = Math.round(Number(durationDays));
    if (!Number.isFinite(daily) || daily < META_ADS_MIN_DAILY_CLP || daily > META_ADS_MAX_DAILY_CLP) {
        return { ok: false, error: `El presupuesto diario debe estar entre $${META_ADS_MIN_DAILY_CLP.toLocaleString('es-CL')} y $${META_ADS_MAX_DAILY_CLP.toLocaleString('es-CL')}.` };
    }
    if (!Number.isFinite(days) || days < META_ADS_MIN_DAYS || days > META_ADS_MAX_DAYS) {
        return { ok: false, error: `La campaña debe durar entre ${META_ADS_MIN_DAYS} y ${META_ADS_MAX_DAYS} días.` };
    }
    return { ok: true, daily, days };
}

/** Lo que paga la persona: presupuesto que va a Meta + tarifa de Simple (redondeada a $10) + IVA. */
export function quoteMetaAds(dailyBudgetClp: number, durationDays: number, feePercent = metaAdsFeePercent(), vatPercent = metaAdsVatPercent()): MetaAdsQuote {
    const budgetClp = dailyBudgetClp * durationDays;
    const feeClp = Math.round((budgetClp * feePercent) / 100 / 10) * 10;
    const vatClp = Math.round(((budgetClp + feeClp) * vatPercent) / 100);
    return { dailyBudgetClp, durationDays, budgetClp, feeClp, vatClp, chargeClp: budgetClp + feeClp + vatClp, feePercent, vatPercent };
}

/** De dónde viene el plan de una cuenta Agenda: decide qué puede hacer el admin con él. */
export type AgendaPlanOrigin = 'mercadopago' | 'ending' | 'gift' | 'trial' | 'expired' | 'free';

export function agendaPlanOrigin(input: {
    plan?: string | null;
    planId?: string | null;
    status?: string | null;
    providerStatus?: string | null;
}): AgendaPlanOrigin {
    if (input.status === 'trial') return 'trial';
    if (input.status === 'expired') return 'expired';
    const plan = input.plan ?? input.planId;
    const paid = plan === 'pro' || plan === 'pro_plus' || plan === 'enterprise';
    if (!paid || input.status !== 'active') return 'free';
    if (input.providerStatus === 'authorized' || input.providerStatus === 'active') return 'mercadopago';
    if (input.providerStatus === 'renewal_cancelled') return 'ending';
    return 'gift';
}

export function formatShortDate(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Santiago' }).format(date);
}

export function agendaPlanOriginLabel(origin: AgendaPlanOrigin, expiresAt?: string | null, billingCycle?: string | null): string {
    const until = formatShortDate(expiresAt);
    switch (origin) {
        case 'mercadopago': return `Paga con Mercado Pago${billingCycle === 'annual' ? ' (anual)' : ''}`;
        case 'ending': return until ? `Pagó · no renueva · hasta ${until}` : 'Pagó · no renueva';
        case 'gift': return until ? `Regalo hasta ${until}` : 'Regalo sin fecha';
        case 'trial': return until ? `Prueba hasta ${until}` : 'Prueba';
        case 'expired': return 'Vencido';
        default: return 'Gratis';
    }
}

export function agendaPlanOriginTone(origin: AgendaPlanOrigin): 'success' | 'info' | 'warning' | 'neutral' {
    if (origin === 'mercadopago') return 'success';
    if (origin === 'gift' || origin === 'trial') return 'info';
    if (origin === 'ending' || origin === 'expired') return 'warning';
    return 'neutral';
}

/**
 * Plan de Agenda normalizado. La ficha recibe dos formas: la del usuario (`plan`) y la del
 * espacio de trabajo (`planId`); leer solo `plan` mostraba a un Pro como Gratis.
 */
export function agendaPlanOf(sub?: { plan?: string | null; planId?: string | null } | null): 'free' | 'pro' | 'enterprise' {
    const plan = sub?.plan ?? sub?.planId;
    if (plan === 'enterprise') return 'enterprise';
    if (plan === 'pro' || plan === 'pro_plus') return 'pro';
    return 'free';
}

/**
 * Regla de inasistencia de SimpleAgenda: qué pasa con lo pagado por adelantado si la persona
 * no llega o cancela con menos aviso del pedido. Se guarda en `deposit_no_show_policy`:
 * 'refund' | 'forfeit' | 'credit' | 'keep:NN' (el profesional conserva el NN % y devuelve el resto).
 */
export type AgendaNoShowPolicyKind = 'refund' | 'keep' | 'forfeit' | 'credit';

export type AgendaNoShowPolicy = { kind: AgendaNoShowPolicyKind; keepPercent: number };

export const AGENDA_NO_SHOW_DEFAULT_KEEP_PERCENT = 50;

export function parseAgendaNoShowPolicy(raw: string | null | undefined): AgendaNoShowPolicy {
    const value = (raw ?? '').trim();
    if (value === 'refund') return { kind: 'refund', keepPercent: 0 };
    if (value === 'credit') return { kind: 'credit', keepPercent: 0 };
    const keep = /^keep:(\d{1,2})$/.exec(value);
    if (keep) {
        const percent = Number(keep[1]);
        if (percent >= 1 && percent <= 99) return { kind: 'keep', keepPercent: percent };
    }
    return { kind: 'forfeit', keepPercent: 100 };
}

export function serializeAgendaNoShowPolicy(policy: AgendaNoShowPolicy): string {
    if (policy.kind === 'keep') return `keep:${Math.min(99, Math.max(1, Math.round(policy.keepPercent)))}`;
    return policy.kind;
}

/** Valida lo que llega del panel. Devuelve el valor a guardar o un error. */
export function validateAgendaNoShowPolicy(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
    if (typeof raw !== 'string') return { ok: false, error: 'Elige qué pasa con lo pagado si no llegan.' };
    if (raw === 'refund' || raw === 'forfeit' || raw === 'credit') return { ok: true, value: raw };
    const keep = /^keep:(\d{1,3})$/.exec(raw);
    if (keep) {
        const percent = Number(keep[1]);
        if (percent >= 1 && percent <= 99) return { ok: true, value: `keep:${percent}` };
        return { ok: false, error: 'El porcentaje que conservas debe estar entre 1% y 99%.' };
    }
    return { ok: false, error: 'Elige qué pasa con lo pagado si no llegan.' };
}

/** Frase para quien reserva. */
export function agendaNoShowPolicySentence(raw: string | null | undefined, cancellationHours: number): string {
    const policy = parseAgendaNoShowPolicy(raw);
    const when = `Si no llegas o cancelas con menos de ${cancellationHours} h de aviso`;
    switch (policy.kind) {
        case 'refund': return `${when}, se te devuelve lo pagado.`;
        case 'credit': return `${when}, lo pagado queda como saldo a favor para otra cita.`;
        case 'keep': return `${when}, se te devuelve el ${100 - policy.keepPercent}% de lo pagado.`;
        default: return `${when}, lo pagado no se devuelve.`;
    }
}

/** Cuánto devolver (o dejar a favor) de lo pagado cuando la persona no llegó. */
export function agendaNoShowSettlement(raw: string | null | undefined, paidAmount: number): {
    refund: number;
    kept: number;
    credit: number;
} {
    const paid = Math.max(0, Math.round(paidAmount));
    const policy = parseAgendaNoShowPolicy(raw);
    if (policy.kind === 'refund') return { refund: paid, kept: 0, credit: 0 };
    if (policy.kind === 'credit') return { refund: 0, kept: 0, credit: paid };
    if (policy.kind === 'keep') {
        const kept = Math.round((paid * policy.keepPercent) / 100);
        return { refund: paid - kept, kept, credit: 0 };
    }
    return { refund: 0, kept: paid, credit: 0 };
}

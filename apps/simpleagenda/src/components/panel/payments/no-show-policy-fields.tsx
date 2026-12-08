'use client';

import Link from 'next/link';
import { PanelHelpTip } from '@simple/ui/panel';
import {
    AGENDA_NO_SHOW_DEFAULT_KEEP_PERCENT,
    agendaNoShowPolicySentence,
    agendaNoShowSettlement,
    parseAgendaNoShowPolicy,
    serializeAgendaNoShowPolicy,
    type AgendaNoShowPolicyKind,
} from '@simple/utils';
import { fmtCLPExact as fmtCLP } from '@/lib/format';

const OPTIONS: Array<{ kind: AgendaNoShowPolicyKind; label: string }> = [
    { kind: 'refund', label: 'Se devuelve todo lo pagado' },
    { kind: 'keep', label: 'Conservas un porcentaje y devuelves el resto' },
    { kind: 'forfeit', label: 'No se devuelve nada' },
    { kind: 'credit', label: 'Queda como saldo a favor para otra cita' },
];

/** Regla de inasistencia (Reglas de reserva): qué pasa con lo pagado si no llegan. */
export function NoShowPolicyFields({
    value,
    onChange,
    cancellationHours,
    clientLabel,
    requiresAdvancePayment,
}: {
    /** Valor guardado: 'refund' | 'forfeit' | 'credit' | 'keep:NN'. */
    value: string;
    onChange: (next: string) => void;
    cancellationHours: number;
    clientLabel: string;
    requiresAdvancePayment: boolean;
}) {
    const policy = parseAgendaNoShowPolicy(value);
    const percent = policy.kind === 'keep' ? policy.keepPercent : AGENDA_NO_SHOW_DEFAULT_KEEP_PERCENT;
    const examplePrice = 30000;
    const example = agendaNoShowSettlement(value, examplePrice);

    return (
        <section className="space-y-3 rounded-2xl border p-4" style={{ borderColor: 'var(--border)' }}>
            <div>
                <h3 className="inline-flex items-center gap-1 text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                    Si no llega o cancela con menos de {cancellationHours} h de aviso
                    <PanelHelpTip label="Cómo funciona la regla de inasistencia">
                        Es la regla que tu {clientLabel} ve antes de pagar. SimpleAgenda no mueve el dinero por ti:
                        cuando marques la cita como «No asistió» te diremos cuánto devolver, y tú haces la devolución
                        desde Mercado Pago o por transferencia.
                    </PanelHelpTip>
                </h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
                    Aplica a lo que se paga por adelantado, sea el total o un abono.
                </p>
            </div>

            {!requiresAdvancePayment ? (
                <p className="rounded-xl border px-3 py-2 text-xs" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}>
                    Hoy no pides pago anticipado, así que esta regla no se muestra al reservar.{' '}
                    <Link href="/panel/cobros/como-te-pagan" className="font-semibold underline">Activarlo en Cobros</Link>
                </p>
            ) : null}

            <div className="flex flex-col gap-2" role="radiogroup" aria-label="Qué pasa con lo pagado si no llegan">
                {OPTIONS.map((option) => (
                    <label key={option.kind} className="flex cursor-pointer flex-wrap items-center gap-2 text-sm" style={{ color: 'var(--fg)' }}>
                        <input
                            type="radio"
                            name="no-show-policy"
                            checked={policy.kind === option.kind}
                            onChange={() => onChange(serializeAgendaNoShowPolicy({ kind: option.kind, keepPercent: percent }))}
                        />
                        {option.label}
                        {option.kind === 'keep' && policy.kind === 'keep' ? (
                            <span className="inline-flex items-center gap-1.5">
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    max={99}
                                    step={1}
                                    value={percent}
                                    onChange={(event) => {
                                        const next = Math.min(99, Math.max(1, Math.round(Number(event.target.value) || 0)));
                                        onChange(serializeAgendaNoShowPolicy({ kind: 'keep', keepPercent: next }));
                                    }}
                                    className="field-input w-20"
                                    aria-label="Porcentaje que conservas"
                                />
                                <span className="text-sm" style={{ color: 'var(--fg-muted)' }}>%</span>
                            </span>
                        ) : null}
                    </label>
                ))}
            </div>

            <div className="rounded-xl border px-3 py-2 text-xs leading-relaxed" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)', color: 'var(--fg-secondary)' }}>
                <p><span className="font-semibold">Tu {clientLabel} verá:</span> {agendaNoShowPolicySentence(value, cancellationHours)}</p>
                <p className="mt-1" style={{ color: 'var(--fg-muted)' }}>
                    Ejemplo con {fmtCLP(examplePrice)} pagados:{' '}
                    {policy.kind === 'credit'
                        ? `queda ${fmtCLP(example.credit)} a favor para otra cita.`
                        : `conservas ${fmtCLP(example.kept)} y devuelves ${fmtCLP(example.refund)}.`}
                </p>
            </div>
        </section>
    );
}

'use client';

import type { DepositNoShowPolicy } from '@/lib/agenda-api';
import { depositAmountFor, DEPOSIT_POLICY_LABELS } from '@/lib/deposit';
import { fmtCLP } from '@/lib/format';
import { PanelHelpTip } from '@simple/ui/panel';

export type DepositForm = {
    advancePaymentMode: 'full' | 'deposit';
    depositType: 'percent' | 'fixed';
    /** Texto del campo (se valida al guardar). */
    depositValue: string;
    depositNoShowPolicy: DepositNoShowPolicy;
};

export function depositFormFromProfile(profile: {
    advancePaymentMode?: 'full' | 'deposit';
    depositType?: 'percent' | 'fixed';
    depositValue?: number;
    depositNoShowPolicy?: DepositNoShowPolicy;
}): DepositForm {
    return {
        advancePaymentMode: profile.advancePaymentMode === 'deposit' ? 'deposit' : 'full',
        depositType: profile.depositType === 'fixed' ? 'fixed' : 'percent',
        depositValue: String(profile.depositValue ?? 30),
        depositNoShowPolicy: profile.depositNoShowPolicy ?? 'forfeit',
    };
}

/** Error para mostrar antes de guardar, o null si está bien. */
export function depositFormError(form: DepositForm): string | null {
    if (form.advancePaymentMode !== 'deposit') return null;
    const value = Number(form.depositValue);
    if (!form.depositValue.trim() || !Number.isInteger(value) || value <= 0) return 'Indica la seña como un número entero mayor que cero.';
    if (form.depositType === 'percent' && (value < 5 || value > 90)) return 'La seña debe estar entre 5% y 90% del precio.';
    return null;
}

function Choice<T extends string>({ value, options, onChange, ariaLabel }: {
    value: T;
    options: Array<{ value: T; label: string }>;
    onChange: (next: T) => void;
    ariaLabel: string;
}) {
    return (
        <div role="radiogroup" aria-label={ariaLabel} className="inline-flex rounded-xl border p-1 gap-1" style={{ borderColor: 'var(--border)' }}>
            {options.map((option) => {
                const active = option.value === value;
                return (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onChange(option.value)}
                        className="rounded-button px-3 py-1.5 text-xs font-medium transition-colors"
                        style={active
                            ? { background: 'var(--accent)', color: 'var(--accent-contrast)' }
                            : { color: 'var(--fg-secondary)' }}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

/** Cobrar el total o solo una seña, y qué pasa con la seña si no llegan. */
export function DepositSettingsFields({
    value,
    onChange,
    cancellationHours,
    clientLabel,
}: {
    value: DepositForm;
    onChange: (next: DepositForm) => void;
    cancellationHours: number;
    clientLabel: string;
}) {
    const set = <K extends keyof DepositForm>(key: K, next: DepositForm[K]) => onChange({ ...value, [key]: next });
    const examplePrice = 30000;
    const exampleDeposit = depositAmountFor(
        { advancePaymentMode: value.advancePaymentMode, depositType: value.depositType, depositValue: Number(value.depositValue) || 0 },
        examplePrice,
    );

    return (
        <div className="mb-4 space-y-3">
            <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>¿Cuánto se paga al reservar?</span>
                <Choice
                    ariaLabel="Cuánto se paga al reservar"
                    value={value.advancePaymentMode}
                    onChange={(next) => set('advancePaymentMode', next)}
                    options={[
                        { value: 'full', label: 'El total' },
                        { value: 'deposit', label: 'Una seña' },
                    ]}
                />
            </div>

            {value.advancePaymentMode === 'deposit' ? (
                <div className="space-y-3 rounded-xl border p-3" style={{ borderColor: 'var(--border)', background: 'var(--bg-subtle)' }}>
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>Seña</span>
                            <Choice
                                ariaLabel="Tipo de seña"
                                value={value.depositType}
                                onChange={(next) => set('depositType', next)}
                                options={[
                                    { value: 'percent', label: 'Porcentaje' },
                                    { value: 'fixed', label: 'Monto fijo' },
                                ]}
                            />
                        </div>
                        <label className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                                {value.depositType === 'percent' ? 'Porcentaje del precio' : 'Monto'}
                            </span>
                            <div className="flex items-center gap-1.5">
                                {value.depositType === 'fixed' ? <span className="text-sm" style={{ color: 'var(--fg-muted)' }}>$</span> : null}
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    min={value.depositType === 'percent' ? 5 : 1}
                                    max={value.depositType === 'percent' ? 90 : undefined}
                                    step={1}
                                    value={value.depositValue}
                                    onChange={(event) => set('depositValue', event.target.value)}
                                    className="field-input w-28"
                                    aria-label={value.depositType === 'percent' ? 'Porcentaje de la seña' : 'Monto de la seña'}
                                />
                                {value.depositType === 'percent' ? <span className="text-sm" style={{ color: 'var(--fg-muted)' }}>%</span> : null}
                            </div>
                        </label>
                    </div>
                    {exampleDeposit.isDeposit ? (
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Ejemplo: en una atención de {fmtCLP(examplePrice)}, el {clientLabel} paga {fmtCLP(exampleDeposit.amount)} al reservar y {fmtCLP(examplePrice - exampleDeposit.amount)} en la cita.
                        </p>
                    ) : (
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Si la seña es igual o mayor que el precio de una atención, se pide el total.
                        </p>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>
                            Si no llega o cancela con menos de {cancellationHours} h de aviso
                            <PanelHelpTip label="Qué pasa con la seña">
                                Es la regla que tu {clientLabel} ve antes de pagar. SimpleAgenda no mueve el dinero por ti:
                                si eliges devolverla o dejarla como abono, tú haces la transferencia o la descuentas en su próxima cita.
                            </PanelHelpTip>
                        </span>
                        <div className="flex flex-col gap-1.5">
                            {(Object.keys(DEPOSIT_POLICY_LABELS) as DepositNoShowPolicy[]).map((policy) => (
                                <label key={policy} className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: 'var(--fg)' }}>
                                    <input
                                        type="radio"
                                        name="deposit-no-show-policy"
                                        checked={value.depositNoShowPolicy === policy}
                                        onChange={() => set('depositNoShowPolicy', policy)}
                                    />
                                    {DEPOSIT_POLICY_LABELS[policy]}
                                </label>
                            ))}
                        </div>
                        <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                            Se muestra al reservar. El plazo de aviso se cambia en Reglas de reserva.
                        </p>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

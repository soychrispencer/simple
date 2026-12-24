'use client';

import type { DepositNoShowPolicy } from '@/lib/agenda-api';
import Link from 'next/link';
import { ClpInput } from '@simple/ui/panel';
import { depositAmountFor } from '@/lib/deposit';
import { formatClp } from '@/lib/format';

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
    if (!form.depositValue.trim() || !Number.isInteger(value) || value <= 0) return 'Indica el abono como un número entero mayor que cero.';
    if (form.depositType === 'percent' && (value < 5 || value > 90)) return 'El abono debe estar entre 5% y 90% del precio.';
    return null;
}

function Choice<T extends string>({ value, options, onChange, ariaLabel }: {
    value: T;
    options: Array<{ value: T; label: string }>;
    onChange: (next: T) => void;
    ariaLabel: string;
}) {
    return (
        <div role="radiogroup" aria-label={ariaLabel} className="inline-flex rounded-xl border p-1 gap-1 border-(--border)">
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

/** Cobrar el total o solo un abono, y qué pasa con el abono si no llegan. */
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
                <span className="text-xs font-medium text-(--fg-muted)">¿Cuánto se paga al reservar?</span>
                <Choice
                    ariaLabel="Cuánto se paga al reservar"
                    value={value.advancePaymentMode}
                    onChange={(next) => set('advancePaymentMode', next)}
                    options={[
                        { value: 'full', label: 'El total' },
                        { value: 'deposit', label: 'Un abono' },
                    ]}
                />
            </div>

            {value.advancePaymentMode === 'deposit' ? (
                <div className="space-y-3 rounded-xl border p-3 bg-(--bg-subtle) border-(--border)">
                    <div className="flex flex-wrap items-end gap-3">
                        <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-(--fg-muted)">Abono</span>
                            <Choice
                                ariaLabel="Tipo de abono"
                                value={value.depositType}
                                onChange={(next) => set('depositType', next)}
                                options={[
                                    { value: 'percent', label: 'Porcentaje' },
                                    { value: 'fixed', label: 'Monto fijo' },
                                ]}
                            />
                        </div>
                        <label className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-(--fg-muted)">
                                {value.depositType === 'percent' ? 'Porcentaje del precio' : 'Monto'}
                            </span>
                            <div className="flex items-center gap-1.5">
                                {value.depositType === 'fixed' ? <span className="text-sm text-(--fg-muted)">$</span> : null}
                                {value.depositType === 'percent' ? (
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min={5}
                                        max={90}
                                        step={1}
                                        value={value.depositValue}
                                        onChange={(event) => set('depositValue', event.target.value)}
                                        className="field-input w-28"
                                        aria-label="Porcentaje del abono"
                                    />
                                ) : (
                                    <ClpInput value={value.depositValue} onValueChange={(amount) => set('depositValue', amount)} className="field-input w-28" aria-label="Monto del abono" />
                                )}
                                {value.depositType === 'percent' ? <span className="text-sm text-(--fg-muted)">%</span> : null}
                            </div>
                        </label>
                    </div>
                    {exampleDeposit.isDeposit ? (
                        <p className="text-xs text-(--fg-muted)">
                            Ejemplo: en una atención de {formatClp(examplePrice)}, el {clientLabel} paga {formatClp(exampleDeposit.amount)} al reservar y {formatClp(examplePrice - exampleDeposit.amount)} en la cita.
                        </p>
                    ) : (
                        <p className="text-xs text-(--fg-muted)">
                            Si el abono es igual o mayor que el precio de una atención, se pide el total.
                        </p>
                    )}

                    <p className="text-xs text-(--fg-muted)">
                        Qué pasa con lo pagado si no llega o cancela con menos de {cancellationHours} h de aviso se define en{' '}
                        <Link href="/panel/disponibilidad/reservas" className="font-semibold underline">Reglas de reserva</Link>.
                    </p>
                </div>
            ) : null}
        </div>
    );
}

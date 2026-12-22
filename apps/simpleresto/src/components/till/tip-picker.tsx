'use client';

import { FormError } from '@simple/ui/panel';
import { percentOf } from '@/lib/account';
import { useT } from '@/lib/i18n';
import { MoneyInput, parseAmount } from './money-input';

export type TipChoice = { kind: 'none' } | { kind: 'percent'; percent: number } | { kind: 'custom'; text: string };

export const NO_TIP: TipChoice = { kind: 'none' };

/** null: lo escrito no sirve como propina (el servidor no acepta más que la venta). */
export function tipAmount(choice: TipChoice, baseMinor: number, currency: string): number | null {
    if (choice.kind === 'none') return 0;
    if (choice.kind === 'percent') return percentOf(baseMinor, choice.percent);
    if (!choice.text.trim()) return 0;
    const parsed = parseAmount(choice.text, currency);
    return parsed !== null && parsed <= baseMinor ? parsed : null;
}

/** La propina es del cliente: parte sin elegir y nunca se agrega sola. */
export function TipPicker({ value, baseMinor, currency, suggestedPercent, money, disabled = false, onChange }: {
    value: TipChoice;
    baseMinor: number;
    currency: string;
    suggestedPercent: number;
    money: (amountMinor: number) => string;
    disabled?: boolean;
    onChange: (value: TipChoice) => void;
}) {
    const t = useT();
    const percents = [...new Set([suggestedPercent, 15])].filter((percent) => percent > 0).sort((a, b) => a - b);
    const invalid = tipAmount(value, baseMinor, currency) === null;
    return (
        <fieldset disabled={disabled} className="grid gap-2">
            <legend className="mb-2 flex w-full items-baseline justify-between gap-3 text-sm font-medium">{t('Propina')} <span className="text-[13px] font-normal text-fg-muted">{t('Voluntaria')}</span></legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Propina">
                <button type="button" role="radio" className="rt-chip" aria-checked={value.kind === 'none'} onClick={() => onChange(NO_TIP)}>{t('Sin propina')}</button>
                {percents.map((percent) => (
                    <button key={percent} type="button" role="radio" className="rt-chip" aria-checked={value.kind === 'percent' && value.percent === percent} onClick={() => onChange({ kind: 'percent', percent })}>
                        {percent}% · {money(percentOf(baseMinor, percent))}
                    </button>
                ))}
                <button type="button" role="radio" className="rt-chip" aria-checked={value.kind === 'custom'} onClick={() => onChange({ kind: 'custom', text: '' })}>{t('Otra')}</button>
            </div>
            {value.kind === 'custom' ? (
                <div className="mt-1">
                    <MoneyInput value={value.text} currency={currency} onChange={(text) => onChange({ kind: 'custom', text })} label="Propina" invalid={invalid} autoFocus />
                    {invalid ? <FormError className="mt-1.5">{t('La propina no puede superar lo que se paga.')}</FormError> : null}
                </div>
            ) : null}
        </fieldset>
    );
}

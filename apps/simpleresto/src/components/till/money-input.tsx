'use client';

import { CURRENCY_LOCALE, CURRENCY_MINOR_DIGITS, parseMoneyInput, type CurrencyCode } from '@simple/utils';

/** Texto tal como se escribe → unidad mínima. null si está vacío o no se entiende. */
export function parseAmount(value: string, currency: string): number | null {
    const parsed = parseMoneyInput(value, currency as CurrencyCode);
    return parsed && parsed.amountMinor >= 0 ? parsed.amountMinor : null;
}

/** Unidad mínima → texto editable, sin símbolo ("12.500"). */
export function amountText(amountMinor: number, currency: string): string {
    const digits = CURRENCY_MINOR_DIGITS[currency as CurrencyCode] ?? 2;
    return new Intl.NumberFormat(CURRENCY_LOCALE[currency as CurrencyCode] ?? 'es-CL', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amountMinor / 10 ** digits);
}

/** Campo de monto grande. En monedas sin decimales separa los miles al escribir. */
export function MoneyInput({ value, currency, onChange, label, invalid = false, autoFocus = false, disabled = false }: {
    value: string;
    currency: string;
    onChange: (value: string) => void;
    label: string;
    invalid?: boolean;
    autoFocus?: boolean;
    disabled?: boolean;
}) {
    const whole = CURRENCY_MINOR_DIGITS[currency as CurrencyCode] === 0;
    return (
        <div className="rt-money" data-invalid={invalid}>
            <span aria-hidden>$</span>
            <input
                inputMode={whole ? 'numeric' : 'decimal'}
                autoComplete="off"
                aria-label={label}
                aria-invalid={invalid}
                placeholder="0"
                maxLength={14}
                value={value}
                autoFocus={autoFocus}
                disabled={disabled}
                onChange={(event) => {
                    const raw = event.target.value;
                    if (!whole) return onChange(raw.replace(/[^\d.,]/g, ''));
                    const digits = raw.replace(/\D/g, '');
                    onChange(digits ? amountText(Number(digits), currency) : '');
                }}
            />
        </div>
    );
}

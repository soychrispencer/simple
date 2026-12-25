/**
 * Money (Core). Montos siempre en enteros de la unidad mínima de la moneda
 * (`amountMinor`) junto a su `currency`. Nunca floats para dinero (ADR-009).
 *
 * CLP no tiene decimales: $4.500 se guarda como 4500. USD 12,50 como 1250.
 */

export const MONEY_CURRENCIES = ['CLP', 'USD', 'MXN', 'COP', 'ARS', 'PEN', 'BRL', 'UYU'] as const;
export type CurrencyCode = (typeof MONEY_CURRENCIES)[number];

/** Decimales de la unidad mínima según ISO 4217 (uso práctico en LATAM). */
export const CURRENCY_MINOR_DIGITS: Record<CurrencyCode, number> = {
    CLP: 0,
    USD: 2,
    MXN: 2,
    COP: 2,
    ARS: 2,
    PEN: 2,
    BRL: 2,
    UYU: 2,
};

export const CURRENCY_LOCALE: Record<CurrencyCode, string> = {
    CLP: 'es-CL',
    USD: 'en-US',
    MXN: 'es-MX',
    COP: 'es-CO',
    ARS: 'es-AR',
    PEN: 'es-PE',
    BRL: 'pt-BR',
    UYU: 'es-UY',
};

export type Money = {
    readonly amountMinor: number;
    readonly currency: CurrencyCode;
};

export class MoneyError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MoneyError';
    }
}

export function isCurrencyCode(value: unknown): value is CurrencyCode {
    return typeof value === 'string' && (MONEY_CURRENCIES as readonly string[]).includes(value);
}

function assertInteger(value: number, label: string): void {
    if (!Number.isSafeInteger(value)) {
        throw new MoneyError(`${label} debe ser un entero seguro (recibido: ${value}).`);
    }
}

export function money(amountMinor: number, currency: CurrencyCode): Money {
    assertInteger(amountMinor, 'amountMinor');
    if (!isCurrencyCode(currency)) throw new MoneyError(`Moneda no soportada: ${String(currency)}.`);
    return Object.freeze({ amountMinor, currency });
}

export function zeroMoney(currency: CurrencyCode): Money {
    return money(0, currency);
}

function assertSameCurrency(a: Money, b: Money): void {
    if (a.currency !== b.currency) {
        throw new MoneyError(`No se pueden combinar ${a.currency} y ${b.currency} en un mismo cálculo.`);
    }
}

function checked(amountMinor: number, currency: CurrencyCode): Money {
    if (!Number.isSafeInteger(amountMinor)) throw new MoneyError('El resultado excede el rango seguro.');
    return money(amountMinor, currency);
}

export function addMoney(a: Money, b: Money): Money {
    assertSameCurrency(a, b);
    return checked(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
    assertSameCurrency(a, b);
    return checked(a.amountMinor - b.amountMinor, a.currency);
}

/** Multiplica por una cantidad entera (unidades vendidas). */
export function multiplyMoney(a: Money, quantity: number): Money {
    assertInteger(quantity, 'quantity');
    return checked(a.amountMinor * quantity, a.currency);
}

export function sumMoney(items: readonly Money[], currency: CurrencyCode): Money {
    return items.reduce<Money>((total, item) => addMoney(total, item), zeroMoney(currency));
}

/**
 * Porcentaje en puntos básicos (1250 = 12,5 %), redondeado half-up a la unidad
 * mínima. Sirve para descuentos e impuestos sin floats acumulados.
 */
export function percentOfMoney(a: Money, basisPoints: number): Money {
    assertInteger(basisPoints, 'basisPoints');
    const raw = a.amountMinor * basisPoints;
    const rounded = raw >= 0 ? Math.floor((raw + 5000) / 10000) : -Math.floor((-raw + 5000) / 10000);
    return checked(rounded, a.currency);
}

export function compareMoney(a: Money, b: Money): -1 | 0 | 1 {
    assertSameCurrency(a, b);
    return a.amountMinor === b.amountMinor ? 0 : a.amountMinor < b.amountMinor ? -1 : 1;
}

export function isNegativeMoney(a: Money): boolean {
    return a.amountMinor < 0;
}

/** Convierte un monto ingresado por una persona ("4.500", "12,50") a unidad mínima. */
export function parseMoneyInput(input: string, currency: CurrencyCode): Money | null {
    const digits = CURRENCY_MINOR_DIGITS[currency];
    const cleaned = input.trim().replace(/[^\d.,-]/g, '');
    if (!cleaned) return null;
    let normalized: string;
    if (digits === 0) {
        normalized = cleaned.replace(/[.,]/g, '');
    } else {
        const lastSep = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'));
        const decimalsLength = lastSep >= 0 ? cleaned.length - lastSep - 1 : 0;
        if (lastSep >= 0 && decimalsLength > 0 && decimalsLength <= digits) {
            normalized = `${cleaned.slice(0, lastSep).replace(/[.,]/g, '')}.${cleaned.slice(lastSep + 1)}`;
        } else {
            normalized = cleaned.replace(/[.,]/g, '');
        }
    }
    if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
    const [whole, fraction = ''] = normalized.replace('-', '').split('.');
    const minorText = `${whole}${fraction.padEnd(digits, '0')}`;
    const amount = Number(minorText) * (normalized.startsWith('-') ? -1 : 1);
    if (!Number.isSafeInteger(amount)) return null;
    return money(amount, currency);
}

export function formatMoney(a: Money, locale?: string): string {
    const digits = CURRENCY_MINOR_DIGITS[a.currency];
    return new Intl.NumberFormat(locale ?? CURRENCY_LOCALE[a.currency], {
        style: 'currency',
        currency: a.currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(a.amountMinor / 10 ** digits);
}

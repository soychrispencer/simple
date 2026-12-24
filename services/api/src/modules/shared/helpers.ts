// Shared helper functions

// Type coercion helpers
export function asString(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value);
}

export function asNumber(value: unknown, fallback = 0): number {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
}

export function asObject<T extends Record<string, unknown>>(value: unknown): T {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return value as T;
    }
    return {} as T;
}

/** Número escrito a la chilena: «$15.000.000», «UF 4.200,5», «45.000 km». Vacío o ilegible → null. */
export function parseNumberFromString(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    // Solo el primer número del texto: en «100 m2» el 2 es parte de la unidad.
    const first = value.match(/-?\d[\d.,]*/)?.[0];
    if (!first) return null;
    const parsed = Number(first.replace(/\.(?=\d{3}(?!\d))/g, '').replace(/[.,]+$/, '').replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
}

export function asArray<T>(value: unknown): T[] {
    if (Array.isArray(value)) return value as T[];
    if (value === null || value === undefined) return [];
    return [value as T];
}

// Date utilities
export function toISOString(date: Date | number | string): string {
    if (date instanceof Date) return date.toISOString();
    if (typeof date === 'number') return new Date(date).toISOString();
    return new Date(date).toISOString();
}

export function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

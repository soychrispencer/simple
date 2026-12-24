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

export { parseNumberFromString } from '@simple/utils';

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

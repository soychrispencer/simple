/** Lee `?limit=` de una URL: siempre entrega un entero entre 1 y `max`. */
export function parseLimit(raw: string | null | undefined, fallback: number, max: number): number {
    const value = raw?.trim() ? Number(raw) : Number.NaN;
    return Number.isFinite(value) ? Math.min(max, Math.max(1, Math.trunc(value))) : fallback;
}

/** Lee `?page=` u `?offset=`: un entero desde `min`; cualquier texto raro vale `min`. */
export function parsePosition(raw: string | null | undefined, min = 0): number {
    const value = raw?.trim() ? Number(raw) : Number.NaN;
    return Number.isSafeInteger(Math.trunc(value)) ? Math.max(min, Math.trunc(value)) : min;
}

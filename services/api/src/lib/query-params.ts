/** Lee `?limit=` de una URL: siempre entrega un entero entre 1 y `max`. */
export function parseLimit(raw: string | null | undefined, fallback: number, max: number): number {
    const value = raw?.trim() ? Number(raw) : Number.NaN;
    return Number.isFinite(value) ? Math.min(max, Math.max(1, Math.trunc(value))) : fallback;
}

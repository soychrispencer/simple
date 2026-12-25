/** Hora de pared en una zona ("2026-12-22T20:30") → instante. null si no se entiende. */
export function zonedToDate(local: string, timezone: string): Date | null {
    const wanted = Date.parse(`${local.slice(0, 16)}:00Z`);
    if (!Number.isFinite(wanted) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(local)) return null;
    const wall = (at: number) => Date.parse(`${localDateTime(new Date(at), timezone)}:00Z`);
    let at = wanted;
    // La segunda vuelta corrige si el primer ajuste cruzó un cambio de hora.
    for (let i = 0; i < 2; i += 1) at += wanted - wall(at);
    return new Date(at);
}

/** Instante → "2026-12-22T20:30" en esa zona. */
export const localDateTime = (at: Date, timezone: string): string => new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' }).format(at).replace(' ', 'T');

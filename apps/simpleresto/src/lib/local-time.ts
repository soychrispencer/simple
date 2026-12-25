/** Fecha de hoy en el local, como `2026-12-22`. */
export const localToday = (timezone: string, at = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** Hora de pared del local ("2026-12-22", "20:30") → instante. */
export function zonedIso(date: string, time: string, timezone: string): string {
    const wanted = Date.parse(`${date}T${time}:00Z`);
    const wall = (at: number) => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, dateStyle: 'short', timeStyle: 'medium' }).format(new Date(at)).replace(' ', 'T')}Z`);
    let at = wanted;
    // Dos vueltas bastan: la segunda corrige si el primer ajuste cruzó un cambio de hora.
    for (let i = 0; i < 2; i += 1) at += wanted - wall(at);
    return new Date(at).toISOString();
}

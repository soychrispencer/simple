import { addDays } from './local-time';

/** Lunes de la semana de esa fecha. */
export const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
export const dayLabel = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-CL', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)).replace('.', '');
export function weekLabel(monday: string): string {
    const sunday = addDays(monday, 6);
    return monday.slice(0, 7) === sunday.slice(0, 7)
        ? `${Number(monday.slice(8))} al ${dayLabel(sunday, { day: 'numeric', month: 'long' })}`
        : `${dayLabel(monday, { day: 'numeric', month: 'short' })} al ${dayLabel(sunday, { day: 'numeric', month: 'short' })}`;
}
export function hoursLabel(minutes: number): string {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
/** Si termina antes de lo que empieza, termina al día siguiente. */
export const endDate = (date: string, from: string, to: string) => (to <= from ? addDays(date, 1) : date);

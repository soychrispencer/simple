import { normalizeTimezone, parseDateTimeInTimezone } from './timezones.js';

/**
 * Fechas de calendario (YYYY-MM-DD). `date.toISOString().slice(0, 10)` NO sirve para «hoy»:
 * da la fecha en hora universal, que en Chile ya es mañana desde las 20:00 o 21:00.
 */

const pad = (value: number) => String(value).padStart(2, '0');

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; /** 1 = lunes … 7 = domingo. */ weekday: number };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Fecha y hora de pared en la zona indicada (Chile si no se indica o no es válida). */
export function zonedParts(date: Date, timezone?: string | null): ZonedParts {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: normalizeTimezone(timezone),
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
    return {
        year: Number(get('year')),
        month: Number(get('month')),
        day: Number(get('day')),
        hour: Number(get('hour')),
        minute: Number(get('minute')),
        weekday: WEEKDAYS.indexOf(get('weekday')) + 1,
    };
}

/** Día de un instante en la zona indicada. */
export function dateKey(date: Date, timezone?: string | null): string {
    const { year, month, day } = zonedParts(date, timezone);
    return `${year}-${pad(month)}-${pad(day)}`;
}

/** Hoy en la zona indicada. */
export function todayKey(timezone?: string | null): string {
    return dateKey(new Date(), timezone);
}

/** Día según el reloj del dispositivo: para calendarios armados con `new Date(año, mes, día)`. */
export function localDateKey(date: Date = new Date()): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Suma días a una fecha de calendario. Devuelve '' si no es una fecha. */
export function addDaysToKey(key: string, days: number): string {
    const [year, month, day] = key.split('-').map(Number);
    const moved = new Date(Date.UTC(year!, month! - 1, day! + days));
    return Number.isNaN(moved.getTime()) ? '' : moved.toISOString().slice(0, 10);
}

/** Primer instante del día en la zona indicada, también cuando el cambio de hora se salta la medianoche. */
export function dayStart(key: string, timezone?: string | null): Date {
    const candidate = parseDateTimeInTimezone(`${key}T00:00`, normalizeTimezone(timezone));
    for (let minutes = 0; minutes <= 180; minutes += 15) {
        const instant = new Date(candidate.getTime() + minutes * 60_000);
        if (dateKey(instant, timezone) === key) return instant;
    }
    return candidate;
}

/** Medianoche local del día indicado (acepta días o meses fuera de rango: 0, 32, 13…). */
export function zonedDayStart(year: number, month: number, day: number, timezone?: string | null): Date {
    return dayStart(new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10), timezone);
}

/** Inicio del mes actual, desplazado `offset` meses (-1 = el anterior). */
export function monthStart(now: Date, timezone?: string | null, offset = 0): Date {
    const { year, month } = zonedParts(now, timezone);
    return zonedDayStart(year, month + offset, 1, timezone);
}

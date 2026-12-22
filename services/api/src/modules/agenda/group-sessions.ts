import { parseDateTimeInTimezone } from '@simple/utils';

/**
 * Sesiones grupales: el profesional fija una o varias fechas (hora local) y cada cupo reservado
 * es una cita normal en ese horario. Aquí solo se calculan las fechas.
 */

export const MAX_SESSION_DATES = 30;

const LOCAL_DATE_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type GroupSchedule = {
    startsAt?: Date | null;
    sessionDates?: string[] | null;
    sessionRepeatWeekly?: boolean | null;
    sessionStatus?: string | null;
};

/** Fechas válidas, sin repetir y ordenadas. Devuelve null si alguna no se entiende. */
export function normalizeSessionDates(input: unknown): string[] | null {
    if (!Array.isArray(input)) return null;
    const dates = new Set<string>();
    for (const raw of input) {
        const value = typeof raw === 'string' ? raw.trim() : '';
        const match = value.match(LOCAL_DATE_TIME);
        if (!match || addDays(match[1]!, 0) !== match[1]) return null;
        dates.add(value);
    }
    return [...dates].sort().slice(0, MAX_SESSION_DATES);
}

function addDays(date: string, days: number): string {
    const [year, month, day] = date.split('-').map(Number);
    const moved = new Date(Date.UTC(year!, month! - 1, day! + days));
    return Number.isNaN(moved.getTime()) ? '' : moved.toISOString().slice(0, 10);
}

/** Inicios de sesión dentro de [from, to). Repetir semanalmente mantiene la hora local. */
export function sessionStarts(service: GroupSchedule, timezone: string, from: Date, to: Date): Date[] {
    if (service.sessionStatus === 'cancelled' || service.sessionStatus === 'completed') return [];
    const found = new Map<number, Date>();
    const add = (date: Date) => {
        if (date >= from && date < to) found.set(date.getTime(), date);
    };
    const dates = service.sessionDates ?? [];
    // Sesiones creadas antes de las fechas múltiples: solo tienen starts_at.
    if (dates.length === 0 && service.startsAt) {
        const first = service.startsAt;
        if (!service.sessionRepeatWeekly) add(first);
    }
    for (const local of dates) {
        const base = parseDateTimeInTimezone(local, timezone);
        if (Number.isNaN(base.getTime())) continue;
        if (!service.sessionRepeatWeekly) {
            add(base);
            continue;
        }
        const [date, time] = local.split('T') as [string, string];
        const firstWeek = Math.max(0, Math.floor((from.getTime() - base.getTime()) / WEEK_MS) - 1);
        for (let week = firstWeek; week < firstWeek + 520; week += 1) {
            const occurrence = parseDateTimeInTimezone(`${addDays(date, week * 7)}T${time}`, timezone);
            if (occurrence >= to) break;
            add(occurrence);
        }
    }
    return [...found.values()].sort((a, b) => a.getTime() - b.getTime());
}

/** Personas inscritas en una sesión: cupos reservados en línea más los anotados a mano. */
export function bookedForSession(
    startsAt: Date,
    bookings: Array<{ startsAt: Date }>,
    manual: Array<{ sessionStartsAt?: Date | null }>,
    /** Fecha a la que pertenecen las inscripciones antiguas, que no guardaban cuál. */
    legacyStartsAt: Date | null | undefined,
): number {
    const time = startsAt.getTime();
    return bookings.filter((item) => item.startsAt.getTime() === time).length
        + manual.filter((item) => (item.sessionStartsAt ?? legacyStartsAt)?.getTime() === time).length;
}

import { z } from 'zod';

/** `day`: 1 = lunes … 7 = domingo. Si `closes` no es posterior a `opens`, cierra al día siguiente. */
export const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Escribe la hora como 09:30.');
const periodSchema = z.object({
    day: z.number().int().min(1).max(7),
    opens: timeSchema,
    closes: timeSchema,
});
export type OpeningPeriod = z.infer<typeof periodSchema>;

const DAY = 24 * 60;
const WEEK = 7 * DAY;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOf = (minute: number) => `${String(Math.floor((minute % DAY) / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Minutos desde el lunes a las 00:00. El fin puede pasar de la semana (domingo que cierra el lunes). */
function toRange(period: OpeningPeriod): { start: number; end: number } {
    const start = (period.day - 1) * DAY + minutesOf(period.opens);
    const end = (period.day - 1) * DAY + minutesOf(period.closes);
    return { start, end: end > start ? end : end + DAY };
}

function hasOverlap(periods: OpeningPeriod[]): boolean {
    const ranges = periods.map(toRange).sort((a, b) => a.start - b.start);
    return ranges.some((range, index) => {
        const next = ranges[index + 1] ?? (index > 0 ? { start: ranges[0].start + WEEK } : null);
        return next !== null && range.end > next.start;
    });
}

export const openingHoursSchema = z.array(periodSchema)
    .min(1, 'Marca al menos un día abierto.')
    .max(21, 'Son demasiados horarios.')
    .refine((periods) => !hasOverlap(periods), 'Hay horarios que se cruzan. Revisa las horas de apertura y cierre.')
    .transform((periods) => [...periods].sort((a, b) => a.day - b.day || a.opens.localeCompare(b.opens)));

export type OpeningStatus = {
    open: boolean;
    /** Hora de cierre si está abierto; null si nunca cierra. */
    closesAt: string | null;
    /** Próxima apertura si está cerrado. */
    opensAt: { day: number; time: string; daysAhead: number } | null;
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Estado del local en su propia zona horaria. */
export function openingStatus(periods: OpeningPeriod[], timezone: string, at: Date = new Date()): OpeningStatus {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
    const dayIndex = WEEKDAYS.indexOf(part('weekday'));
    const now = dayIndex * DAY + Number(part('hour')) * 60 + Number(part('minute'));

    const ranges = periods.map(toRange);
    const current = ranges.find(({ start, end }) => (start <= now && now < end) || (start <= now + WEEK && now + WEEK < end));
    if (current) {
        // Turnos pegados (lunes hasta las 00:00 y martes desde las 00:00) son uno solo.
        let end = current.end;
        for (let hops = 0; hops < ranges.length; hops += 1) {
            const next = ranges.find(({ start }) => start === end % WEEK);
            if (!next) return { open: true, closesAt: timeOf(end), opensAt: null };
            end = next.end;
        }
        return { open: true, closesAt: null, opensAt: null };
    }
    const wait = Math.min(...ranges.map(({ start }) => (start - now + WEEK) % WEEK));
    const opens = now + wait;
    return {
        open: false,
        closesAt: null,
        opensAt: { day: (Math.floor(opens / DAY) % 7) + 1, time: timeOf(opens), daysAhead: Math.floor(opens / DAY) - dayIndex },
    };
}

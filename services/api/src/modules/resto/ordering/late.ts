import { localDateTime } from '../shared/zoned.js';

const LATE_MS = 2 * 60_000;
const OLDEST_MS = 7 * 24 * 60 * 60_000;

/** Un pedido tomado sin internet llega después: la nota dice cuándo se tomó, para que la cocina no lo repita. */
export function lateOrderNote(note: string | null, takenAt: string | undefined, timezone: string, now = new Date()): string | null {
    const taken = takenAt ? Date.parse(takenAt) : Number.NaN;
    const age = now.getTime() - taken;
    if (!Number.isFinite(age) || age < LATE_MS || age > OLDEST_MS) return note;
    const [date, time] = localDateTime(new Date(taken), timezone).split('T');
    const [today] = localDateTime(now, timezone).split('T');
    const mark = `Tomado sin internet${date === today ? '' : ` el ${date.slice(8)}/${date.slice(5, 7)}`} a las ${time}`;
    return (note ? `${mark}. ${note}` : mark).slice(0, 280);
}

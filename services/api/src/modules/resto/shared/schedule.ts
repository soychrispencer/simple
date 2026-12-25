import { z } from 'zod';
import type { RestoSchedule } from '../../../db/schema/resto.js';
import { openingStatus, timeSchema } from './hours.js';

export const scheduleSchema = z.object({
    days: z.array(z.number().int().min(1).max(7)).min(1, 'Elige al menos un día.').max(7).transform((days) => [...new Set(days)].sort()),
    from: timeSchema,
    to: timeSchema,
});

/** null = siempre. */
export function scheduleActive(schedule: RestoSchedule | null, timezone: string, at: Date): boolean {
    if (!schedule) return true;
    return openingStatus(schedule.days.map((day) => ({ day, opens: schedule.from, closes: schedule.to })), timezone, at).open;
}

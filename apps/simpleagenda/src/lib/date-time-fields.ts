import { buildTimeSlotOptions } from '@simple/ui';
import { localDateKey } from '@simple/utils';

export function splitDateTimeParts(isoOrLocal: string) {
    if (!isoOrLocal) return { date: '', time: '' };
    if (isoOrLocal.includes('T')) {
        const [d, t] = isoOrLocal.split('T');
        return { date: d ?? '', time: (t ?? '').slice(0, 5) };
    }
    if (isoOrLocal.length === 10) return { date: isoOrLocal, time: '' };
    return { date: '', time: '' };
}

export function mergeDateTimeParts(date: string, time: string) {
    const d = date || localDateKey();
    const t = time || '10:00';
    return `${d}T${t}`;
}

const BASE_TIME_SLOT_OPTIONS = buildTimeSlotOptions(7, 23, 15);

export function getTimeSlotOptions(currentTime: string) {
    if (!currentTime) return BASE_TIME_SLOT_OPTIONS;
    if (BASE_TIME_SLOT_OPTIONS.some((o) => o.value === currentTime)) {
        return BASE_TIME_SLOT_OPTIONS;
    }
    return [...BASE_TIME_SLOT_OPTIONS, { value: currentTime, label: currentTime }].sort((a, b) =>
        a.value.localeCompare(b.value),
    );
}

export const MAX_MIN_NOTICE_HOURS = 168;

/** Quita las horas que empiezan antes de la anticipación mínima que pide el profesional. */
export function applyMinNotice<T extends { startsAt: string }>(slots: T[], minNoticeHours: number | null | undefined, now = Date.now()): T[] {
    const hours = Number(minNoticeHours) || 0;
    if (hours <= 0) return slots;
    const earliest = now + hours * 3_600_000;
    return slots.filter((slot) => new Date(slot.startsAt).getTime() >= earliest);
}

/** Acepta solo horas enteras entre 0 y una semana. */
export function parseMinNoticeHours(value: unknown): number | null {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_MIN_NOTICE_HOURS ? value : null;
}

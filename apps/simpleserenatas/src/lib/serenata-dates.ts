import { todayKey } from '@simple/utils';
import type { Serenata } from '@/lib/serenatas-api';

export const DEFAULT_SERENATA_TIMEZONE = 'America/Santiago';

/** Fecha (YYYY-MM-DD) de una serenata. El API la guarda a mediodía UTC, así que el día no cambia con la zona. */
export function eventDateYmd(value: string | null | undefined): string | null {
    const raw = value?.trim();
    if (!raw) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export function isEventOnOrAfterToday(
    eventDate: string,
    timezone = DEFAULT_SERENATA_TIMEZONE,
    todayYmd = todayKey(timezone),
): boolean {
    const ymd = eventDateYmd(eventDate);
    if (!ymd) return false;
    return ymd >= todayYmd;
}

export function isEventBeforeToday(
    eventDate: string,
    timezone = DEFAULT_SERENATA_TIMEZONE,
    todayYmd = todayKey(timezone),
): boolean {
    const ymd = eventDateYmd(eventDate);
    if (!ymd) return false;
    return ymd < todayYmd;
}

/** Estados que siguen abiertos tras la fecha del evento hasta cierre manual. */
export const CLOSURE_PENDING_STATUSES = ['scheduled', 'accepted_pending_group'] as const satisfies readonly Serenata['status'][];

export function needsClosure(item: Serenata, timezone = DEFAULT_SERENATA_TIMEZONE): boolean {
    if (!CLOSURE_PENDING_STATUSES.includes(item.status as (typeof CLOSURE_PENDING_STATUSES)[number])) {
        return false;
    }
    return isEventBeforeToday(item.eventDate, timezone);
}

/** Programada y con fecha de evento hoy o futura. */
export function isUpcomingScheduled(item: Serenata, timezone = DEFAULT_SERENATA_TIMEZONE): boolean {
    return item.status === 'scheduled' && isEventOnOrAfterToday(item.eventDate, timezone);
}

export function resolveSerenataBusinessTimezone(
    mariachi?: { timezone?: string | null } | null,
): string {
    return mariachi?.timezone?.trim() || DEFAULT_SERENATA_TIMEZONE;
}

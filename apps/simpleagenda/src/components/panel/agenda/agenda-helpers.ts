import { resolveBookingModality } from '@simple/utils';
import type { AgendaAppointment, AgendaLocation, AgendaProfile, AgendaService } from '@/lib/agenda-api';
import { formatClp } from '@/lib/format';

export const DEFAULT_TIMEZONE = 'America/Santiago';

export type WeekRule = { dayOfWeek: number; isActive?: boolean; modality?: string };

export type ManualPaymentMethod = 'mp' | 'transfer' | 'link' | 'cash';

export function defaultManualPaymentMethod(profile: AgendaProfile | null): ManualPaymentMethod {
    if (profile?.acceptsMp && profile.mpConnected) return 'mp';
    if (profile?.acceptsTransfer && profile.bankTransferData) return 'transfer';
    if (profile?.acceptsPaymentLink && profile.paymentLinkUrl) return 'link';
    return 'cash';
}

export function defaultPresentialLocation(locations: AgendaLocation[]): string {
    const active = locations.find((l) => l.isActive);
    return active?.addressLine || active?.name || '';
}

export function buildPendingPaymentWaInstructions(
    appt: AgendaAppointment,
    profile: AgendaProfile | null,
): string | null {
    if (appt.paymentStatus !== 'pending' || !(Number(appt.price ?? 0) > 0)) return null;
    const amount = Number(appt.depositAmount ?? 0) > 0 ? Number(appt.depositAmount) : Number(appt.price);
    const amountStr = formatClp(amount);
    if (appt.bookingPaymentMethod === 'mp' && appt.mpCheckoutUrl) {
        return `Link de pago Mercado Pago (${amountStr}): ${appt.mpCheckoutUrl}`;
    }
    if (appt.bookingPaymentMethod === 'transfer' && profile?.acceptsTransfer && profile.bankTransferData) {
        const bt = profile.bankTransferData;
        return [
            `Datos para transferir (${amountStr}):`,
            bt.bank ? `Banco: ${bt.bank}` : null,
            bt.accountType ? `Tipo: ${bt.accountType}` : null,
            bt.accountNumber ? `Cuenta: ${bt.accountNumber}` : null,
            bt.holderName ? `Titular: ${bt.holderName}` : null,
            bt.holderRut ? `RUT: ${bt.holderRut}` : null,
            bt.alias ? `Alias: ${bt.alias}` : null,
        ].filter(Boolean).join('\n');
    }
    if (appt.bookingPaymentMethod === 'link' && profile?.acceptsPaymentLink && profile.paymentLinkUrl) {
        return `Link de pago (${amountStr}): ${profile.paymentLinkUrl}`;
    }
    return null;
}

export function formatTimeTz(iso: string, tz: string): string {
    return new Date(iso).toLocaleTimeString('es-CL', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: tz,
    });
}

export function getWeekStart(date: Date): Date {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day; // Monday first
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
}

export function addDays(date: Date, n: number): Date {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
}

export function defaultAppointmentModality(service: AgendaService | undefined): 'online' | 'presential' {
    if (!service) return 'online';
    return resolveBookingModality(service) ?? 'online';
}

/** Modalidad única del día según el horario semanal; null si se atiende de las dos formas. */
export function dayModalityOf(rules: WeekRule[], date: string): 'online' | 'presential' | null {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const modality = rules.find((rule) => rule.dayOfWeek === weekday && rule.isActive !== false)?.modality;
    return modality === 'online' || modality === 'presential' ? modality : null;
}

export function appointmentModalityOptions(service: AgendaService | undefined): Array<'online' | 'presential'> {
    if (!service) return ['online', 'presential'];
    const options: Array<'online' | 'presential'> = [];
    if (service.isOnline) options.push('online');
    if (service.isPresential) options.push('presential');
    return options.length > 0 ? options : ['online'];
}

export function toDatetimeLocalValue(iso: string | Date, tz: string = DEFAULT_TIMEZONE): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        }).formatToParts(d);
        const getVal = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
        return `${getVal('year')}-${getVal('month')}-${getVal('day')}T${getVal('hour')}:${getVal('minute')}`;
    } catch {
        const pad = (n: number) => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
}

export function isoDateInput(date: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function getMonthStart(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function getMonthEnd(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59);
}

export function getMonthGridDays(monthDate: Date): Date[] {
    const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);
    const last = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0);
    // Start from Monday of the week containing the 1st
    const gridStart = new Date(first);
    const startDay = first.getDay();
    gridStart.setDate(first.getDate() - (startDay === 0 ? 6 : startDay - 1));
    // End on Sunday of the week containing the last day
    const gridEnd = new Date(last);
    const endDay = last.getDay();
    if (endDay !== 0) gridEnd.setDate(last.getDate() + (7 - endDay));

    const days: Date[] = [];
    const cur = new Date(gridStart);
    while (cur <= gridEnd) {
        days.push(new Date(cur));
        cur.setDate(cur.getDate() + 1);
    }
    return days;
}

export type ViewMode = 'day' | 'week' | 'month';

export const DAY_VIEW_HOUR_START = 7;
export const DAY_VIEW_HOUR_END = 22;
export const DAY_VIEW_HOUR_HEIGHT = 56;

/** Rango visible del calendario según la vista. */
export function visibleRange(view: ViewMode, dates: { day: Date; week: Date; month: Date }): { from: string; to: string } {
    if (view === 'month') return { from: getMonthStart(dates.month).toISOString(), to: getMonthEnd(dates.month).toISOString() };
    const start = view === 'day' ? dates.day : dates.week;
    const end = view === 'day' ? new Date(dates.day) : addDays(dates.week, 6);
    end.setHours(23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
}

export function appointmentServiceName(appt: AgendaAppointment, services: AgendaService[]): string | null {
    return appt.service?.name ?? services.find((service) => service.id === appt.serviceId)?.name ?? null;
}

export function appointmentPaymentLabel(appt: AgendaAppointment): string | null {
    if (!(Number(appt.price ?? 0) > 0)) return null;
    if (appt.paymentStatus === 'paid') return 'Pagado';
    if (appt.paymentStatus === 'partial') return 'Abono';
    return appt.paymentStatus === 'pending' ? 'Por pagar' : null;
}

/** Saldo por cobrar: tiene precio y no está pagada, eximida ni devuelta. */
export function isUnpaidAppointment(appt: AgendaAppointment): boolean {
    return Number(appt.price ?? 0) > 0 && !['paid', 'not_required', 'waived', 'refunded'].includes(appt.paymentStatus ?? '');
}

const STATUS_DETAIL: Record<string, string> = {
    pending: 'por confirmar',
    completed: 'asistió',
    cancelled: 'cancelada',
    no_show: 'no asistió',
};

/** «Masaje, por confirmar, por pagar»: el estado de una cita en una línea, para las listas. */
export function appointmentDetail(appt: AgendaAppointment, services: AgendaService[]): string {
    const status = STATUS_DETAIL[appt.status] ?? (appt.clientConfirmedAt ? 'confirmó' : null);
    const payment = appt.status === 'cancelled' || !(Number(appt.price ?? 0) > 0) ? null
        : appt.paymentStatus === 'paid' ? 'pagada'
            : appt.paymentStatus === 'partial' ? 'con abono'
                : isUnpaidAppointment(appt) ? 'por pagar' : null;
    return [appointmentServiceName(appt, services) ?? 'Cita', status, payment].filter(Boolean).join(', ');
}

export function isOpenAppointment(appt: AgendaAppointment): boolean {
    return appt.status !== 'cancelled' && appt.status !== 'completed';
}

export function hasPendingPayment(appt: AgendaAppointment): boolean {
    return appt.paymentStatus === 'pending' && Number(appt.price ?? 0) > 0;
}

export function isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Reparte en columnas las citas que se topan, para que ninguna tape a otra.
 * Devuelve la columna de cada una y cuántas comparten ese tramo.
 */
export function overlapColumns(ranges: Array<{ id: string; start: number; end: number }>): Map<string, { column: number; columns: number }> {
    const result = new Map<string, { column: number; columns: number }>();
    let group: Array<{ id: string; column: number }> = [];
    let columnEnds: number[] = [];
    let groupEnd = -Infinity;
    const closeGroup = () => {
        for (const { id, column } of group) result.set(id, { column, columns: columnEnds.length });
        group = [];
        columnEnds = [];
    };
    for (const range of [...ranges].sort((a, b) => a.start - b.start || b.end - a.end)) {
        if (range.start >= groupEnd) {
            closeGroup();
            groupEnd = -Infinity;
        }
        const free = columnEnds.findIndex((end) => end <= range.start);
        const column = free === -1 ? columnEnds.length : free;
        columnEnds[column] = range.end;
        groupEnd = Math.max(groupEnd, range.end);
        group.push({ id: range.id, column });
    }
    closeGroup();
    return result;
}

const pad = (value: number) => String(value).padStart(2, '0');

export function blockRangeLabel(startMin: number, endMin: number): string {
    if (startMin === 0 && endMin >= 23 * 60 + 59) return 'Todo el día';
    const label = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`;
    return `${label(startMin)}–${label(Math.min(endMin, 24 * 60 - 1))}`;
}

export const minutesLabel = (minutes: number) => `${pad(Math.floor(minutes / 60) % 24)}:${pad(Math.floor(minutes % 60))}`;

const MIN_FREE_MINUTES = 30;

type TimelineItem = { id: string; start: number; end: number; busy: boolean };
type FreeItem = TimelineItem & { kind: 'free' };

/**
 * Ordena lo que hay en el día y agrega los espacios libres de 30 minutos o más entre una cosa y otra.
 * `from` es desde cuándo interesa lo libre (ahora, si es hoy); null no agrega espacios (días pasados).
 */
export function dayTimeline<T extends TimelineItem>(items: T[], from: number | null): Array<T | FreeItem> {
    const result: Array<T | FreeItem> = [];
    let busyUntil: number | null = null;
    for (const item of [...items].sort((a, b) => a.start - b.start || a.end - b.end)) {
        if (item.busy) {
            if (from !== null && busyUntil !== null) {
                // Las horas libres parten en cuartos de hora: nadie agenda a las 12:07.
                const start = Math.ceil(Math.max(busyUntil, from) / 15) * 15;
                if (item.start - start >= MIN_FREE_MINUTES) result.push({ kind: 'free', id: `free-${start}`, start, end: item.start, busy: false });
            }
            busyUntil = Math.max(busyUntil ?? 0, item.end);
        }
        result.push(item);
    }
    return result;
}

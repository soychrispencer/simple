/**
 * Meta del mes y resumen semanal del profesional (etapa 5a).
 * - Meta: ingresos (Pro) o citas del mes, con el avance en la zona horaria del profesional.
 * - Resumen: correo del lunes en la mañana con la semana pasada, la que empieza y la meta.
 */
import { and, eq, gte, inArray, isNotNull, lt, notInArray, or, sql, isNull } from 'drizzle-orm';
import { db } from '../../db/index.js';
import {
    agendaAppointments,
    agendaClients,
    agendaNpsResponses,
    agendaPayments,
    agendaProfessionalProfiles,
} from '../../db/schema.js';
import { isFreePlan } from './plan-limits.js';

type Profile = typeof agendaProfessionalProfiles.$inferSelect;

export const MONTH_GOAL_KINDS = ['revenue', 'appointments'] as const;
export type MonthGoalKind = (typeof MONTH_GOAL_KINDS)[number];
const GOAL_MAX: Record<MonthGoalKind, number> = { revenue: 2_000_000_000, appointments: 10_000 };

/** Hora local (lunes) desde la que puede salir el resumen, y hasta cuándo se reintenta. */
const SUMMARY_LOCAL_HOURS = { from: 8, until: 12 };
const SUMMARY_MIN_GAP_MS = 5 * 86_400_000;

// ── Fechas en la zona del profesional ────────────────────────────────────────

type LocalParts = { year: number; month: number; day: number; hour: number; weekday: number };
const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function localParts(date: Date, timezone: string | null | undefined): LocalParts {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone || 'America/Santiago',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return { year: Number(get('year')), month: Number(get('month')), day: Number(get('day')), hour: Number(get('hour')), weekday: WEEKDAYS[get('weekday')] ?? 1 };
}

function offsetMs(date: Date, timezone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Medianoche local del día indicado (acepta días o meses fuera de rango: 0, 32, 13…). */
export function zonedDayStart(year: number, month: number, day: number, timezone: string | null | undefined): Date {
    const tz = timezone || 'America/Santiago';
    const guess = Date.UTC(year, month - 1, day);
    const first = offsetMs(new Date(guess), tz);
    let result = guess - first;
    const second = offsetMs(new Date(result), tz);
    if (second !== first) result = guess - second;
    return new Date(result);
}

export function monthRange(now: Date, timezone: string | null | undefined) {
    const { year, month, day } = localParts(now, timezone);
    const start = zonedDayStart(year, month, 1, timezone);
    const end = zonedDayStart(year, month + 1, 1, timezone);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { start, end, day, daysInMonth };
}

/**
 * Los 7 días que terminan hoy a medianoche y los 7 que empiezan hoy, en hora local.
 * El lunes (cuando sale el resumen) es justo la semana pasada y la que empieza.
 */
export function weekRanges(now: Date, timezone: string | null | undefined) {
    const { year, month, day } = localParts(now, timezone);
    return {
        lastWeekStart: zonedDayStart(year, month, day - 7, timezone),
        thisWeekStart: zonedDayStart(year, month, day, timezone),
        thisWeekEnd: zonedDayStart(year, month, day + 7, timezone),
    };
}

// ── Meta del mes ─────────────────────────────────────────────────────────────

export type MonthGoalProgress = {
    kind: MonthGoalKind;
    target: number;
    /** La meta de ingresos es Pro: con plan Gratis queda guardada pero no se calcula. */
    locked: boolean;
    current: number;
    /** Solo ingresos: valor de las citas agendadas que faltan este mes y aún no se pagan. */
    scheduled: number;
    day: number;
    daysInMonth: number;
};

const EXCLUDED_STATUSES = ['cancelled', 'no_show'];

export async function monthGoalProgress(profile: Profile, now = new Date()): Promise<MonthGoalProgress | null> {
    const kind = profile.monthlyGoalKind as MonthGoalKind | null;
    const target = Number(profile.monthlyGoalTarget ?? 0);
    if (!kind || !(MONTH_GOAL_KINDS as readonly string[]).includes(kind) || target <= 0) return null;
    const { start, end, day, daysInMonth } = monthRange(now, profile.timezone);
    const base = { kind, target, day, daysInMonth, current: 0, scheduled: 0, locked: false };

    if (kind === 'appointments') {
        const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(agendaAppointments).where(and(
            eq(agendaAppointments.professionalId, profile.id),
            gte(agendaAppointments.startsAt, start),
            lt(agendaAppointments.startsAt, end),
            notInArray(agendaAppointments.status, EXCLUDED_STATUSES),
        ));
        return { ...base, current: Number(row?.n ?? 0) };
    }

    if (isFreePlan(profile)) return { ...base, locked: true };
    const [[paid], [scheduled]] = await Promise.all([
        db.select({ total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)` }).from(agendaPayments).where(and(
            eq(agendaPayments.professionalId, profile.id),
            eq(agendaPayments.status, 'paid'),
            gte(agendaPayments.paidAt, start),
            lt(agendaPayments.paidAt, end),
        )),
        db.select({ total: sql<string>`coalesce(sum(${agendaAppointments.price}), 0)` }).from(agendaAppointments).where(and(
            eq(agendaAppointments.professionalId, profile.id),
            gte(agendaAppointments.startsAt, now),
            lt(agendaAppointments.startsAt, end),
            inArray(agendaAppointments.status, ['pending', 'confirmed']),
            notInArray(agendaAppointments.paymentStatus, ['paid', 'refunded', 'waived']),
        )),
    ]);
    return { ...base, current: Math.round(Number(paid?.total ?? 0)), scheduled: Math.round(Number(scheduled?.total ?? 0)) };
}

/** Valida la meta y el resumen que llegan en PATCH /profile. Devuelve solo lo que vino. */
export function parseMonthGoalPatch(body: Record<string, unknown>, profile: Profile): { updates: Record<string, unknown>; error?: string } {
    const updates: Record<string, unknown> = {};
    if ('weeklySummaryEnabled' in body) {
        if (typeof body.weeklySummaryEnabled !== 'boolean') return { updates, error: 'Ajuste del resumen semanal inválido.' };
        updates.weeklySummaryEnabled = body.weeklySummaryEnabled;
    }
    if ('monthlyGoal' in body) {
        const goal = body.monthlyGoal;
        if (goal === null) {
            updates.monthlyGoalKind = null;
            updates.monthlyGoalTarget = null;
            return { updates };
        }
        if (!goal || typeof goal !== 'object' || Array.isArray(goal)) return { updates, error: 'Meta inválida.' };
        const { kind, target } = goal as { kind?: unknown; target?: unknown };
        if (typeof kind !== 'string' || !(MONTH_GOAL_KINDS as readonly string[]).includes(kind)) return { updates, error: 'Elige si la meta es de ingresos o de citas.' };
        const value = Number(target);
        if (!Number.isInteger(value) || value < 1 || value > GOAL_MAX[kind as MonthGoalKind]) {
            return { updates, error: kind === 'revenue' ? 'Escribe la meta en pesos, sin decimales.' : 'Escribe cuántas citas quieres tener este mes.' };
        }
        if (kind === 'revenue' && isFreePlan(profile)) return { updates, error: 'La meta de ingresos es parte de Pro. Puedes ponerte una meta de citas.' };
        updates.monthlyGoalKind = kind;
        updates.monthlyGoalTarget = value;
    }
    return { updates };
}

// ── Resumen semanal ──────────────────────────────────────────────────────────

export type WeeklySummary = {
    weekStart: string;
    weekEnd: string;
    attended: number;
    noShows: number;
    cancelled: number;
    newClients: number;
    /** null en plan Gratis. */
    revenue: number | null;
    reviews: { count: number; average: number | null };
    upcoming: number;
    toConfirm: number;
    goal: MonthGoalProgress | null;
};

export async function buildWeeklySummary(profile: Profile, now = new Date()): Promise<WeeklySummary> {
    const { lastWeekStart, thisWeekStart, thisWeekEnd } = weekRanges(now, profile.timezone);
    const inLastWeek = (column: typeof agendaAppointments.startsAt) => and(gte(column, lastWeekStart), lt(column, thisWeekStart));
    const [statusRows, [clients], [paid], [reviews], upcomingRows, goal] = await Promise.all([
        db.select({ status: agendaAppointments.status, n: sql<number>`count(*)::int` }).from(agendaAppointments)
            .where(and(eq(agendaAppointments.professionalId, profile.id), inLastWeek(agendaAppointments.startsAt)))
            .groupBy(agendaAppointments.status),
        db.select({ n: sql<number>`count(*)::int` }).from(agendaClients)
            .where(and(eq(agendaClients.professionalId, profile.id), gte(agendaClients.createdAt, lastWeekStart), lt(agendaClients.createdAt, thisWeekStart))),
        db.select({ total: sql<string>`coalesce(sum(${agendaPayments.amount}), 0)` }).from(agendaPayments)
            .where(and(eq(agendaPayments.professionalId, profile.id), eq(agendaPayments.status, 'paid'), gte(agendaPayments.paidAt, lastWeekStart), lt(agendaPayments.paidAt, thisWeekStart))),
        db.select({ n: sql<number>`count(*)::int`, avg: sql<string | null>`avg(${agendaNpsResponses.score})` }).from(agendaNpsResponses)
            .where(and(
                eq(agendaNpsResponses.professionalId, profile.id),
                isNotNull(agendaNpsResponses.score),
                gte(agendaNpsResponses.submittedAt, lastWeekStart),
                lt(agendaNpsResponses.submittedAt, thisWeekStart),
            )),
        db.select({ status: agendaAppointments.status, n: sql<number>`count(*)::int` }).from(agendaAppointments)
            .where(and(
                eq(agendaAppointments.professionalId, profile.id),
                gte(agendaAppointments.startsAt, now),
                lt(agendaAppointments.startsAt, thisWeekEnd),
                inArray(agendaAppointments.status, ['pending', 'confirmed']),
            ))
            .groupBy(agendaAppointments.status),
        monthGoalProgress(profile, now),
    ]);
    const byStatus = new Map(statusRows.map((row) => [row.status, Number(row.n)]));
    const upcomingByStatus = new Map(upcomingRows.map((row) => [row.status, Number(row.n)]));
    const reviewCount = Number(reviews?.n ?? 0);
    return {
        weekStart: lastWeekStart.toISOString(),
        weekEnd: new Date(thisWeekStart.getTime() - 1).toISOString(),
        attended: (byStatus.get('completed') ?? 0) + (byStatus.get('confirmed') ?? 0),
        noShows: byStatus.get('no_show') ?? 0,
        cancelled: byStatus.get('cancelled') ?? 0,
        newClients: Number(clients?.n ?? 0),
        revenue: isFreePlan(profile) ? null : Math.round(Number(paid?.total ?? 0)),
        reviews: { count: reviewCount, average: reviewCount > 0 && reviews?.avg != null ? Math.round(Number(reviews.avg) * 10) / 10 : null },
        upcoming: (upcomingByStatus.get('pending') ?? 0) + (upcomingByStatus.get('confirmed') ?? 0),
        toConfirm: upcomingByStatus.get('pending') ?? 0,
        goal,
    };
}

/** Sin nada que contar no se manda correo (cuentas nuevas o en pausa). */
export function weeklySummaryHasActivity(summary: WeeklySummary): boolean {
    return summary.attended + summary.noShows + summary.cancelled + summary.newClients + summary.upcoming + summary.reviews.count > 0
        || (summary.revenue ?? 0) > 0;
}

export type WeeklySummarySender = (profile: Profile, summary: WeeklySummary) => Promise<'sent' | 'skipped'>;

/**
 * Recorre a los profesionales con el resumen activo. Sale el lunes entre las 8 y las 12
 * (hora local) y una sola vez por semana: el envío se reserva antes de mandarlo.
 */
export async function sendDueWeeklySummaries(send: WeeklySummarySender, now = new Date(), onlyProfileId?: string): Promise<number> {
    const cutoff = new Date(now.getTime() - SUMMARY_MIN_GAP_MS);
    const profiles = await db.select().from(agendaProfessionalProfiles).where(and(
        eq(agendaProfessionalProfiles.weeklySummaryEnabled, true),
        onlyProfileId ? eq(agendaProfessionalProfiles.id, onlyProfileId) : undefined,
        isNotNull(agendaProfessionalProfiles.userId),
        or(isNull(agendaProfessionalProfiles.weeklySummarySentAt), lt(agendaProfessionalProfiles.weeklySummarySentAt, cutoff)),
    ));
    let sent = 0;
    for (const profile of profiles) {
        const local = localParts(now, profile.timezone);
        if (local.weekday !== 1 || local.hour < SUMMARY_LOCAL_HOURS.from || local.hour >= SUMMARY_LOCAL_HOURS.until) continue;
        const previous = profile.weeklySummarySentAt;
        const [claimed] = await db.update(agendaProfessionalProfiles)
            .set({ weeklySummarySentAt: now })
            .where(and(
                eq(agendaProfessionalProfiles.id, profile.id),
                previous ? eq(agendaProfessionalProfiles.weeklySummarySentAt, previous) : isNull(agendaProfessionalProfiles.weeklySummarySentAt),
            ))
            .returning({ id: agendaProfessionalProfiles.id });
        if (!claimed) continue;
        try {
            const summary = await buildWeeklySummary(profile, now);
            if (!weeklySummaryHasActivity(summary)) continue;
            if ((await send(profile, summary)) === 'sent') sent += 1;
        } catch (error) {
            // Se libera la reserva para reintentar en la próxima hora (hasta las 12).
            await db.update(agendaProfessionalProfiles).set({ weeklySummarySentAt: previous ?? null }).where(eq(agendaProfessionalProfiles.id, profile.id));
            console.error('[agenda] weekly summary failed for', profile.id, error);
        }
    }
    return sent;
}

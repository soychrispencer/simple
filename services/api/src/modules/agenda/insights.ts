/**
 * Cómo va el negocio en un período, comparado con el anterior. Lo usan Inicio («Este mes»), Estadísticas y el resumen semanal.
 * - Atendida: terminada, o confirmada cuya hora ya pasó.
 * - Ganado: cobros pagados en el período; lo devuelto cambia de estado y deja de contar.
 * - Persona nueva: su primera cita atendida cae en el período.
 */
import { and, eq, gte, isNotNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { dateKey, inInsightRange as inRange, insightRanges, insightSeries, type InsightPeriod, type InsightRange as Range } from '@simple/utils';
import { db } from '../../db/index.js';
import { agendaAppointments, agendaNpsResponses, agendaPayments, agendaServices } from '../../db/schema.js';

export type InsightAppointment = {
    startsAt: Date;
    endsAt: Date;
    status: string;
    price: string | number | null;
    /** Quién vino: su ficha o, sin ficha, su nombre. */
    person: string;
    personName: string | null;
    serviceId: string | null;
    serviceName: string | null;
    /** 1 = lunes … 7 = domingo, y la hora, en la zona del profesional. */
    weekday: number;
    hour: number;
};
export type InsightPayment = { amount: string | number; paidAt: Date | null };

export type InsightTotals = {
    revenue: number;
    attended: number;
    people: number;
    newPeople: number;
    /** Ya habían venido antes, aunque la primera vez fuera en este mismo período. */
    returning: number;
    noShows: number;
    cancelled: number;
    /** Valor promedio de las citas atendidas que tenían precio. */
    averagePrice: number;
};

const isAttended = (row: InsightAppointment, now: Date) => row.status === 'completed' || (row.status === 'confirmed' && row.endsAt <= now);

export function insightTotals(appointments: InsightAppointment[], payments: InsightPayment[], firstVisits: ReadonlyMap<string, Date>, range: Range, now: Date): InsightTotals {
    const rows = appointments.filter((row) => inRange(row.startsAt, range));
    const attended = rows.filter((row) => isAttended(row, now));
    const people = new Set(attended.map((row) => row.person));
    const newPeople = [...people].filter((person) => inRange(firstVisits.get(person) ?? null, range)).length;
    const returning = new Set(attended.filter((row) => row.startsAt > (firstVisits.get(row.person) ?? row.startsAt)).map((row) => row.person)).size;
    const priced = attended.filter((row) => Number(row.price ?? 0) > 0);
    return {
        revenue: Math.round(payments.reduce((sum, row) => (inRange(row.paidAt, range) ? sum + Number(row.amount) : sum), 0)),
        attended: attended.length,
        people: people.size,
        newPeople,
        returning,
        noShows: rows.filter((row) => row.status === 'no_show').length,
        cancelled: rows.filter((row) => row.status === 'cancelled').length,
        averagePrice: priced.length ? Math.round(priced.reduce((sum, row) => sum + Number(row.price), 0) / priced.length) : 0,
    };
}

function tally<T extends { count: number }>(rows: InsightAppointment[], keyOf: (row: InsightAppointment) => string, create: (row: InsightAppointment) => T, add?: (item: T, row: InsightAppointment) => void): T[] {
    const map = new Map<string, T>();
    for (const row of rows) {
        const key = keyOf(row);
        const item = map.get(key) ?? create(row);
        item.count += 1;
        add?.(item, row);
        map.set(key, item);
    }
    return [...map.values()];
}

/** El detalle de Estadísticas: qué deja más, quién viene más y cuándo. */
export function insightBreakdown(appointments: InsightAppointment[], range: Range, now: Date) {
    const attended = appointments.filter((row) => inRange(row.startsAt, range) && isAttended(row, now));
    const count = (match: (row: InsightAppointment) => boolean) => attended.filter(match).length;
    const hours = attended.map((row) => row.hour);
    const [firstHour, lastHour] = hours.length ? [Math.min(...hours), Math.max(...hours)] : [0, -1];
    return {
        services: tally(attended, (row) => row.serviceId ?? row.serviceName ?? '', (row) => ({ id: row.serviceId, name: row.serviceName ?? 'Sin servicio', count: 0, revenue: 0 }), (item, row) => { item.revenue += Number(row.price ?? 0); })
            .map((item) => ({ ...item, revenue: Math.round(item.revenue) }))
            .sort((a, b) => b.revenue - a.revenue || b.count - a.count).slice(0, 6),
        clients: tally(attended, (row) => row.person, (row) => ({ key: row.person, name: row.personName ?? 'Sin nombre', count: 0 }))
            .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')).slice(0, 6),
        weekdays: Array.from({ length: 7 }, (_, index) => ({ weekday: index + 1, count: count((row) => row.weekday === index + 1) })),
        hours: Array.from({ length: lastHour - firstHour + 1 }, (_, index) => ({ hour: firstHour + index, count: count((row) => row.hour === firstHour + index) })),
    };
}

/** Quién vino, para contar personas: por su ficha y, si no tiene, por su nombre. */
const person = sql<string>`coalesce(${agendaAppointments.clientId}::text, lower(trim(${agendaAppointments.clientName})), '')`;
const attendedSql = (now: Date): SQL => or(
    eq(agendaAppointments.status, 'completed'),
    and(eq(agendaAppointments.status, 'confirmed'), sql`${agendaAppointments.endsAt} <= ${now.toISOString()}::timestamptz at time zone 'UTC'`),
)!;

async function firstVisitsOf(professionalId: string, now: Date): Promise<Map<string, Date>> {
    const rows = await db.select({ person, first: sql`min(${agendaAppointments.startsAt})`.mapWith(agendaAppointments.startsAt) })
        .from(agendaAppointments)
        .where(and(eq(agendaAppointments.professionalId, professionalId), attendedSql(now)))
        .groupBy(person);
    return new Map(rows.map((row) => [row.person, row.first as Date]));
}

/** Personas que vinieron por primera vez entre dos fechas. */
export async function countNewPeople(professionalId: string, range: Range, now: Date): Promise<number> {
    return [...(await firstVisitsOf(professionalId, now)).values()].filter((first) => inRange(first, range)).length;
}

export async function agendaInsights(professionalId: string, timezone: string, period: InsightPeriod, now = new Date()) {
    const { current, previous, buckets } = insightRanges(period, now, timezone);
    const localStart = sql`(${agendaAppointments.startsAt} at time zone 'UTC' at time zone ${timezone})`;
    const [appointments, payments, firstVisits, [rating]] = await Promise.all([
        db.select({
            startsAt: agendaAppointments.startsAt,
            endsAt: agendaAppointments.endsAt,
            status: agendaAppointments.status,
            price: agendaAppointments.price,
            person,
            personName: agendaAppointments.clientName,
            serviceId: agendaAppointments.serviceId,
            serviceName: agendaServices.name,
            weekday: sql<number>`extract(isodow from ${localStart})::int`,
            hour: sql<number>`extract(hour from ${localStart})::int`,
        }).from(agendaAppointments).leftJoin(agendaServices, eq(agendaAppointments.serviceId, agendaServices.id)).where(and(
            eq(agendaAppointments.professionalId, professionalId),
            gte(agendaAppointments.startsAt, previous.start),
            lt(agendaAppointments.startsAt, current.end),
        )),
        db.select({ amount: agendaPayments.amount, paidAt: agendaPayments.paidAt }).from(agendaPayments).where(and(
            eq(agendaPayments.professionalId, professionalId),
            eq(agendaPayments.status, 'paid'),
            gte(agendaPayments.paidAt, previous.start),
            lt(agendaPayments.paidAt, current.end),
        )),
        firstVisitsOf(professionalId, now),
        db.select({ count: sql<number>`count(*)::int`, average: sql<string | null>`avg(${agendaNpsResponses.score})` }).from(agendaNpsResponses).where(and(
            eq(agendaNpsResponses.professionalId, professionalId),
            isNotNull(agendaNpsResponses.score),
            gte(agendaNpsResponses.submittedAt, current.start),
            lt(agendaNpsResponses.submittedAt, current.end),
        )),
    ]);
    const totals = (range: Range) => insightTotals(appointments, payments, firstVisits, range, now);
    return {
        period,
        /** Con qué se compara, para nombrarlo en pantalla. */
        previousStart: dateKey(previous.start, timezone),
        totals: totals(current),
        previous: totals(previous),
        series: insightSeries(buckets, (range) => {
            const { revenue, attended } = totals(range);
            return { revenue, attended };
        }),
        rating: { count: Number(rating?.count ?? 0), average: rating?.average == null ? null : Math.round(Number(rating.average) * 10) / 10 },
        ...insightBreakdown(appointments, current, now),
    };
}

export type AgendaInsights = Awaited<ReturnType<typeof agendaInsights>>;

/** Lo que ve el plan Gratis: las citas y las personas, sin montos. */
export function withoutMoney(insights: AgendaInsights): AgendaInsights {
    const hide = (totals: InsightTotals) => ({ ...totals, revenue: 0, averagePrice: 0 });
    return {
        ...insights,
        totals: hide(insights.totals),
        previous: hide(insights.previous),
        series: insights.series.map((row) => ({ ...row, revenue: 0 })),
        services: insights.services.map((row) => ({ ...row, revenue: 0 })),
    };
}

import { and, asc, desc, eq, gt, gte, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { restoLocations, restoReservations, restoTables, type RestoReservationStatus } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { normalizePhone } from '../delivery/phone.js';
import { PUBLIC_TOKEN_RE } from '../ordering/public.js';
import { newPublicToken } from '../ordering/service.js';
import { localDate } from '../reports/service.js';
import type { ReservationSettings } from '../shared/customer-settings.js';
import { parseLocationSettings, type RestoLocationSettings } from '../shared/flags.js';
import { openingStatus } from '../shared/hours.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { customersEnabled, findCustomerId } from './benefits.js';
import { reservationCreatedV1, reservationNotifiedV1, reservationStatusChangedV1, reservationUpdatedV1 } from './events.js';
import type { PublicBookingInput, ReservationStatusInput, StaffReservationInput, UpdateReservationInput, WaitlistInput } from './schemas.js';
import { ensureCustomer } from './service.js';

type ReservationRow = typeof restoReservations.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };
const MINUTE = 60_000;
const SLOT_MS = 30 * MINUTE;
const DAY_MS = 24 * 60 * MINUTE;
const LIVE: RestoReservationStatus[] = ['pending', 'confirmed', 'seated'];
const MAX_LIVE_PER_PHONE = 3;

/** Desde cada estado, a cuáles se puede pasar. Los finales admiten corregir un toque equivocado. */
const NEXT: Record<RestoReservationStatus, RestoReservationStatus[]> = {
    pending: ['confirmed', 'seated', 'cancelled'],
    confirmed: ['seated', 'cancelled', 'no_show'],
    seated: ['completed', 'confirmed'],
    completed: ['seated'],
    cancelled: [],
    no_show: ['confirmed', 'seated'],
};

export type ReservationDto = {
    id: string; kind: 'booking' | 'waitlist'; status: RestoReservationStatus; source: ReservationRow['source']; publicToken: string; name: string; phone: string; email: string | null;
    partySize: number; startsAt: string; endsAt: string; note: string | null; table: { id: string; name: string } | null; customerId: string | null; notifiedAt: string | null; createdAt: string;
};

async function toDtos(dbOrTx: any, rows: ReservationRow[]): Promise<ReservationDto[]> {
    const ids = [...new Set(rows.map((row) => row.tableId).filter((id): id is string => id !== null))];
    const tables: Array<{ id: string; name: string }> = ids.length ? await dbOrTx.select({ id: restoTables.id, name: restoTables.name }).from(restoTables).where(inArray(restoTables.id, ids)) : [];
    return rows.map((row) => ({
        id: row.id, kind: row.kind, status: row.status, source: row.source, publicToken: row.publicToken, name: row.name, phone: row.phone, email: row.email, partySize: row.partySize,
        startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), note: row.note, table: tables.find((table) => table.id === row.tableId) ?? null,
        customerId: row.customerId, notifiedAt: row.notifiedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
    }));
}

const midnight = (date: string, timezone: string) => sql`(${date}::timestamp at time zone ${timezone})`;

/** Reservas de un día del local, más la lista de espera de ahora. */
export async function listReservations(db: any, actor: RestoActor, location: RestoLocationRow, date: string): Promise<{ bookings: ReservationDto[]; waitlist: ReservationDto[] }> {
    requirePermission(actor, 'customers:write');
    const rows: ReservationRow[] = await db.select().from(restoReservations).where(and(eq(restoReservations.locationId, location.id), or(
        and(eq(restoReservations.kind, 'booking'), gte(restoReservations.startsAt, midnight(date, location.timezone)), lt(restoReservations.startsAt, sql`(${date}::timestamp + interval '1 day') at time zone ${location.timezone}`)),
        and(eq(restoReservations.kind, 'waitlist'), inArray(restoReservations.status, ['confirmed']), gt(restoReservations.createdAt, new Date(Date.now() - DAY_MS / 2))),
    ))).orderBy(asc(restoReservations.startsAt), asc(restoReservations.createdAt));
    const items = await toDtos(db, rows);
    return { bookings: items.filter((item) => item.kind === 'booking'), waitlist: items.filter((item) => item.kind === 'waitlist') };
}

/** Personas con reserva a la vez, en el momento más lleno del tramo. */
export function peakCovers(rows: Array<{ startsAt: Date; endsAt: Date; partySize: number }>, from: Date, to: Date): number {
    const inside = rows.filter((row) => row.startsAt < to && row.endsAt > from);
    return Math.max(0, ...[from, ...inside.map((row) => row.startsAt).filter((at) => at > from)]
        .map((at) => inside.filter((row) => row.startsAt <= at && row.endsAt > at).reduce((sum, row) => sum + row.partySize, 0)));
}

async function liveBookings(dbOrTx: any, locationId: string, from: Date, to: Date, exceptId?: string): Promise<ReservationRow[]> {
    return dbOrTx.select().from(restoReservations).where(and(
        eq(restoReservations.locationId, locationId), eq(restoReservations.kind, 'booking'), inArray(restoReservations.status, LIVE),
        lt(restoReservations.startsAt, to), gt(restoReservations.endsAt, from), exceptId ? ne(restoReservations.id, exceptId) : undefined,
    ));
}

export const bookingEnabled = (settings: RestoLocationSettings, location: RestoLocationRow) => customersEnabled(location) && settings.reservations.enabled && settings.openingHours !== null;
export const waitlistEnabled = (settings: RestoLocationSettings, location: RestoLocationRow) => customersEnabled(location) && settings.reservations.waitlist;

async function resolvePublic(dbOrTx: any, slug: string, forUpdate = false): Promise<{ location: RestoLocationRow; settings: RestoLocationSettings }> {
    let query = dbOrTx.select().from(restoLocations).where(and(sql`lower(${restoLocations.slug}) = lower(${slug})`, eq(restoLocations.status, 'active'))).limit(1);
    if (forUpdate) query = query.for('update');
    const [location]: RestoLocationRow[] = await query;
    if (!location || !customersEnabled(location)) throw new DomainError('not_found', 'Este local no recibe reservas en línea.');
    return { location, settings: parseLocationSettings(location.settings) };
}

export type PublicBookingInfoDto = { location: { name: string; slug: string; timezone: string; phone: string | null; addressLine: string | null; countryCode: string }; booking: Pick<ReservationSettings, 'maxParty' | 'daysAhead' | 'autoConfirm' | 'durationMinutes'> | null; waitlist: boolean };

export async function getBookingInfo(db: any, slug: string): Promise<PublicBookingInfoDto> {
    const { location, settings } = await resolvePublic(db, slug);
    const { maxParty, daysAhead, autoConfirm, durationMinutes } = settings.reservations;
    const booking = bookingEnabled(settings, location) ? { maxParty, daysAhead, autoConfirm, durationMinutes } : null;
    const waitlist = waitlistEnabled(settings, location);
    if (!booking && !waitlist) throw new DomainError('not_found', 'Este local no recibe reservas en línea.');
    const { name, slug: address, timezone, phone, addressLine, countryCode } = location;
    return { location: { name, slug: address, timezone, phone, addressLine, countryCode }, booking, waitlist };
}

/** Horas de un día en que cabe el grupo. Se atiende hasta que cierra: la última es la que alcanza al menos una hora abierta. */
export async function availableSlots(dbOrTx: any, location: RestoLocationRow, settings: RestoLocationSettings, date: string, party: number, now: Date, exceptId?: string): Promise<string[]> {
    const { reservations, openingHours } = settings;
    if (!openingHours || party > reservations.maxParty) return [];
    const noon = Date.parse(`${date}T12:00:00Z`);
    const first = Math.ceil(Math.max(noon - 26 * 60 * MINUTE, now.getTime() + reservations.noticeMinutes * MINUTE) / SLOT_MS) * SLOT_MS;
    const last = Math.min(noon + 26 * 60 * MINUTE, now.getTime() + reservations.daysAhead * DAY_MS);
    const taken = await liveBookings(dbOrTx, location.id, new Date(first), new Date(last + reservations.durationMinutes * MINUTE), exceptId);
    const slots: string[] = [];
    for (let at = first; at <= last; at += SLOT_MS) {
        const start = new Date(at);
        if (localDate(location.timezone, start) !== date) continue;
        if (!openingStatus(openingHours, location.timezone, start).open || !openingStatus(openingHours, location.timezone, new Date(at + 59 * MINUTE)).open) continue;
        if (peakCovers(taken, start, new Date(at + reservations.durationMinutes * MINUTE)) + party <= reservations.maxCovers) slots.push(start.toISOString());
    }
    return slots;
}

export async function getPublicSlots(db: any, slug: string, date: string, party: number, now = new Date()): Promise<string[]> {
    const { location, settings } = await resolvePublic(db, slug);
    if (!bookingEnabled(settings, location)) throw new DomainError('not_found', 'Este local no recibe reservas en línea.');
    return availableSlots(db, location, settings, date, party, now);
}

type NewReservation = {
    kind: ReservationRow['kind']; status: RestoReservationStatus; source: ReservationRow['source']; name: string; phone: string; email: string | null; partySize: number;
    startsAt: Date; note: string | null; tableId?: string | null; customerId: string | null; userId?: string;
};

async function insertReservation(tx: any, context: CommandContext, location: RestoLocationRow, input: NewReservation, now: Date): Promise<{ row: ReservationRow; event: DomainEventEnvelope }> {
    const { durationMinutes } = parseLocationSettings(location.settings).reservations;
    const { userId, ...values } = input;
    const [row]: ReservationRow[] = await tx.insert(restoReservations).values({
        ...values, accountId: location.accountId, locationId: location.id, publicToken: newPublicToken(), endsAt: new Date(input.startsAt.getTime() + durationMinutes * MINUTE),
        createdByUserId: userId ?? null, createdAt: now, updatedAt: now,
    }).returning();
    const event = buildEvent(reservationCreatedV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { kind: row.kind, partySize: row.partySize, startsAt: row.startsAt.toISOString(), status: row.status, source: row.source } });
    return { row, event };
}

function requirePhone(raw: string, location: RestoLocationRow): string {
    const phone = normalizePhone(raw, location.countryCode);
    if (!phone) throw new DomainError('validation', 'Revisa el teléfono.', { fieldErrors: { phone: 'Revisa el número.' } });
    return phone;
}

async function assertPhoneQuota(tx: any, location: RestoLocationRow, phone: string, now: Date): Promise<void> {
    const [{ live }] = await tx.select({ live: sql<number>`count(*)::int` }).from(restoReservations)
        .where(and(eq(restoReservations.locationId, location.id), eq(restoReservations.phone, phone), inArray(restoReservations.status, ['pending', 'confirmed']), gt(restoReservations.endsAt, now)));
    if (live >= MAX_LIVE_PER_PHONE) throw new DomainError('conflict', 'Ya tienes varias reservas en este local. Llama para agregar otra.');
}

/** Reserva desde internet o WhatsApp. El local se bloquea para no pasar el cupo. */
export async function publicBookingCommand(tx: any, slug: string, input: PublicBookingInput, base: Omit<CommandContext, 'businessId' | 'locationId'>, source: 'guest' | 'whatsapp' = 'guest'): Promise<Output<PublicReservationDto>> {
    const { location, settings } = await resolvePublic(tx, slug, true);
    const now = base.now ?? new Date();
    if (!bookingEnabled(settings, location)) throw new DomainError('not_found', 'Este local no recibe reservas en línea.');
    const phone = requirePhone(input.phone, location);
    if (!(await availableSlots(tx, location, settings, localDate(location.timezone, input.startsAt), input.partySize, now)).includes(input.startsAt.toISOString())) {
        throw new DomainError('conflict', 'Esa hora se acaba de ocupar. Elige otra.', { reason: 'slot_unavailable' });
    }
    await assertPhoneQuota(tx, location, phone, now);
    const context: CommandContext = { ...base, businessId: location.accountId, locationId: location.id };
    const customer = input.consent ? await ensureCustomer(tx, context, location, input, source, now) : null;
    const { row, event } = await insertReservation(tx, context, location, {
        kind: 'booking', status: settings.reservations.autoConfirm ? 'confirmed' : 'pending', source, name: input.name, phone, email: input.email, partySize: input.partySize,
        startsAt: input.startsAt, note: input.note, customerId: customer?.row.id ?? await findCustomerId(tx, location, phone),
    }, now);
    const events = [...customer?.events ?? [], event];
    await writeOutbox(tx, events);
    return { value: await publicView(tx, row, location), events };
}

export async function joinWaitlistCommand(tx: any, slug: string, input: WaitlistInput, base: Omit<CommandContext, 'businessId' | 'locationId'>): Promise<Output<PublicReservationDto>> {
    const { location, settings } = await resolvePublic(tx, slug, true);
    const now = base.now ?? new Date();
    if (!waitlistEnabled(settings, location)) throw new DomainError('not_found', 'Este local no tiene lista de espera.');
    if (settings.openingHours && !openingStatus(settings.openingHours, location.timezone, now).open) throw new DomainError('conflict', 'El local está cerrado en este momento.', { reason: 'closed' });
    const phone = requirePhone(input.phone, location);
    const [already]: ReservationRow[] = await tx.select().from(restoReservations)
        .where(and(eq(restoReservations.locationId, location.id), eq(restoReservations.kind, 'waitlist'), eq(restoReservations.phone, phone), eq(restoReservations.status, 'confirmed'), gt(restoReservations.createdAt, new Date(now.getTime() - DAY_MS / 2)))).limit(1);
    // Sin entregar el lugar de otra persona a quien escriba su número.
    if (already) throw new DomainError('conflict', 'Ese teléfono ya está en la lista de espera.');
    const context: CommandContext = { ...base, businessId: location.accountId, locationId: location.id };
    const { row, event } = await insertReservation(tx, context, location, { kind: 'waitlist', status: 'confirmed', source: 'guest', name: input.name, phone, email: null, partySize: input.partySize, startsAt: now, note: input.note, customerId: await findCustomerId(tx, location, phone) }, now);
    await writeOutbox(tx, [event]);
    return { value: await publicView(tx, row, location), events: [event] };
}

export type PublicReservationDto = {
    token: string; kind: ReservationRow['kind']; status: RestoReservationStatus; name: string; partySize: number; startsAt: string; note: string | null;
    /** Grupos antes en la lista de espera. */
    ahead: number | null;
    notified: boolean; canCancel: boolean;
    location: { name: string; slug: string; timezone: string; phone: string | null; addressLine: string | null };
};

async function publicView(dbOrTx: any, row: ReservationRow, location: RestoLocationRow): Promise<PublicReservationDto> {
    const waiting = row.kind === 'waitlist' && row.status === 'confirmed';
    const [{ ahead }] = waiting ? await dbOrTx.select({ ahead: sql<number>`count(*)::int` }).from(restoReservations)
        .where(and(eq(restoReservations.locationId, location.id), eq(restoReservations.kind, 'waitlist'), eq(restoReservations.status, 'confirmed'), lt(restoReservations.createdAt, row.createdAt), gt(restoReservations.createdAt, new Date(Date.now() - DAY_MS / 2)))) : [{ ahead: null }];
    return {
        token: row.publicToken, kind: row.kind, status: row.status, name: row.name, partySize: row.partySize, startsAt: row.startsAt.toISOString(), note: row.note, ahead, notified: row.notifiedAt !== null,
        canCancel: ['pending', 'confirmed'].includes(row.status) && (waiting || row.startsAt.getTime() > Date.now()),
        location: { name: location.name, slug: location.slug, timezone: location.timezone, phone: location.phone, addressLine: location.addressLine },
    };
}

async function loadByToken(dbOrTx: any, token: string, forUpdate = false): Promise<{ row: ReservationRow; location: RestoLocationRow }> {
    const missing = () => new DomainError('not_found', 'No encontramos esta reserva.');
    if (!PUBLIC_TOKEN_RE.test(token)) throw missing();
    let query = dbOrTx.select().from(restoReservations).where(eq(restoReservations.publicToken, token)).limit(1);
    if (forUpdate) query = query.for('update');
    const [row]: ReservationRow[] = await query;
    if (!row) throw missing();
    const [location]: RestoLocationRow[] = await dbOrTx.select().from(restoLocations).where(eq(restoLocations.id, row.locationId)).limit(1);
    return { row, location };
}

export async function getPublicReservation(db: any, token: string): Promise<PublicReservationDto> {
    const { row, location } = await loadByToken(db, token);
    return publicView(db, row, location);
}

async function changeStatus(tx: any, context: CommandContext, row: ReservationRow, to: RestoReservationStatus, tableId: string | null, now: Date): Promise<{ row: ReservationRow; event: DomainEventEnvelope }> {
    if (!NEXT[row.status].includes(to)) throw new DomainError('conflict', 'La reserva ya cambió de estado. Revisa la lista.');
    const [updated]: ReservationRow[] = await tx.update(restoReservations).set({
        status: to, tableId,
        seatedAt: to === 'seated' ? row.seatedAt ?? now : to === 'confirmed' ? null : row.seatedAt,
        finishedAt: ['completed', 'cancelled', 'no_show'].includes(to) ? now : null,
        updatedAt: now,
    }).where(eq(restoReservations.id, row.id)).returning();
    return { row: updated, event: buildEvent(reservationStatusChangedV1, { ...context, locationId: row.locationId }, { aggregateId: row.id, payload: { from: row.status, to } }) };
}

export async function cancelPublicReservationCommand(tx: any, token: string, base: Omit<CommandContext, 'businessId' | 'locationId'>): Promise<Output<PublicReservationDto>> {
    const { row, location } = await loadByToken(tx, token, true);
    if (row.status === 'cancelled') return { value: await publicView(tx, row, location), events: [] };
    if (!(await publicView(tx, row, location)).canCancel) throw new DomainError('conflict', 'Esta reserva ya no se puede cancelar desde aquí. Llama al local.');
    const { row: updated, event } = await changeStatus(tx, { ...base, businessId: location.accountId, locationId: location.id }, row, 'cancelled', row.tableId, base.now ?? new Date());
    await writeOutbox(tx, [event]);
    return { value: await publicView(tx, updated, location), events: [event] };
}

// ── Equipo ───────────────────────────────────────────────────────────────────

/** La mesa existe y nadie la tiene reservada a esa hora. */
async function assertTableFree(tx: any, location: RestoLocationRow, tableId: string, from: Date, to: Date, exceptId?: string): Promise<void> {
    const [table] = await tx.select().from(restoTables).where(and(eq(restoTables.id, tableId), eq(restoTables.locationId, location.id), eq(restoTables.status, 'active'))).limit(1).for('update');
    if (!table) throw new DomainError('not_found', 'No encontramos esa mesa.');
    const clash = (await liveBookings(tx, location.id, from, to, exceptId)).find((row) => row.tableId === tableId);
    if (clash) {
        const time = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: location.timezone }).format(clash.startsAt);
        throw new DomainError('conflict', `${table.name} está reservada para ${clash.name} a las ${time}.`, { reason: 'table_taken', fieldErrors: { tableId: 'Elige otra mesa.' } });
    }
}

const view = async (tx: any, row: ReservationRow) => (await toDtos(tx, [row]))[0];

/** El equipo puede pasar el cupo o reservar fuera de horario: conoce su sala. */
export async function createReservationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: StaffReservationInput): Promise<Output<ReservationDto>> {
    requirePermission(actor, 'customers:write');
    const now = context.now ?? new Date();
    const startsAt = input.startsAt ?? now;
    const { durationMinutes } = parseLocationSettings(location.settings).reservations;
    if (input.kind === 'booking' && startsAt.getTime() < now.getTime() - DAY_MS / 24) throw new DomainError('validation', 'Esa hora ya pasó.', { fieldErrors: { startsAt: 'Esa hora ya pasó.' } });
    if (input.tableId) await assertTableFree(tx, location, input.tableId, startsAt, new Date(startsAt.getTime() + durationMinutes * MINUTE));
    const phone = requirePhone(input.phone, location);
    const { row, event } = await insertReservation(tx, context, location, {
        kind: input.kind, status: 'confirmed', source: 'staff', name: input.name, phone, email: input.email, partySize: input.partySize, startsAt, note: input.note, tableId: input.tableId,
        customerId: await findCustomerId(tx, location, phone), userId: actor.userId,
    }, now);
    await writeOutbox(tx, [event]);
    return { value: await view(tx, row), events: [event] };
}

async function loadForUpdate(tx: any, location: RestoLocationRow, id: string): Promise<ReservationRow> {
    const [row] = await tx.select().from(restoReservations).where(and(eq(restoReservations.id, id), eq(restoReservations.locationId, location.id))).limit(1).for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos esa reserva.');
    return row;
}

export async function updateReservationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: UpdateReservationInput): Promise<Output<ReservationDto>> {
    requirePermission(actor, 'customers:write');
    const row = await loadForUpdate(tx, location, id);
    if (!LIVE.includes(row.status)) throw new DomainError('conflict', 'Esta reserva ya terminó.');
    const startsAt = input.startsAt ?? row.startsAt;
    const endsAt = new Date(startsAt.getTime() + (row.endsAt.getTime() - row.startsAt.getTime()));
    const tableId = input.tableId === undefined ? row.tableId : input.tableId;
    if (tableId && (tableId !== row.tableId || input.startsAt)) await assertTableFree(tx, location, tableId, startsAt, endsAt, row.id);
    const [updated]: ReservationRow[] = await tx.update(restoReservations).set({
        name: input.name ?? row.name, partySize: input.partySize ?? row.partySize, note: input.note === undefined ? row.note : input.note || null, startsAt, endsAt, tableId, updatedAt: context.now ?? new Date(),
    }).where(eq(restoReservations.id, id)).returning();
    const event = buildEvent(reservationUpdatedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { fields: Object.keys(input) } });
    await writeOutbox(tx, [event]);
    return { value: await view(tx, updated), events: [event] };
}

export async function setReservationStatusCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: ReservationStatusInput): Promise<Output<ReservationDto>> {
    requirePermission(actor, 'customers:write');
    const row = await loadForUpdate(tx, location, id);
    const tableId = input.tableId === undefined ? row.tableId : input.tableId;
    if (row.status === input.status) return { value: await view(tx, row), events: [] };
    const now = context.now ?? new Date();
    if (input.status === 'seated' && tableId && tableId !== row.tableId) await assertTableFree(tx, location, tableId, now, new Date(now.getTime() + 30 * MINUTE), row.id);
    const { row: updated, event } = await changeStatus(tx, context, row, input.status, tableId, now);
    await writeOutbox(tx, [event]);
    return { value: await view(tx, updated), events: [event] };
}

/** "Tu mesa está lista": lo ve en su página, y el equipo puede escribirle por WhatsApp. */
export async function notifyReservationCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<Output<ReservationDto>> {
    requirePermission(actor, 'customers:write');
    const row = await loadForUpdate(tx, location, id);
    if (row.status !== 'confirmed') throw new DomainError('conflict', 'Esta persona ya no está esperando.');
    const [updated]: ReservationRow[] = await tx.update(restoReservations).set({ notifiedAt: context.now ?? new Date() }).where(eq(restoReservations.id, id)).returning();
    const event = buildEvent(reservationNotifiedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: {} });
    await writeOutbox(tx, [event]);
    return { value: await view(tx, updated), events: [event] };
}

/** Próxima reserva de cada mesa en las siguientes tres horas, para el mapa. */
export async function upcomingByTable(db: any, locationId: string, now = new Date()): Promise<Map<string, { name: string; partySize: number; startsAt: string }>> {
    const rows: ReservationRow[] = await db.select().from(restoReservations).where(and(
        eq(restoReservations.locationId, locationId), eq(restoReservations.kind, 'booking'), inArray(restoReservations.status, ['confirmed', 'pending']), sql`${restoReservations.tableId} is not null`,
        gte(restoReservations.startsAt, new Date(now.getTime() - 60 * MINUTE)), lt(restoReservations.startsAt, new Date(now.getTime() + 180 * MINUTE)),
    )).orderBy(desc(restoReservations.startsAt));
    return new Map(rows.map((row) => [row.tableId as string, { name: row.name, partySize: row.partySize, startsAt: row.startsAt.toISOString() }]));
}

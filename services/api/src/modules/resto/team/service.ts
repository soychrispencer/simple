import { and, asc, eq, gt, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accountUsers, users } from '../../../db/schema.js';
import { restoLocations, restoTimeEntries, restoWorkShifts } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { restoRoleFromAccountRole, type RestoRole } from '../shared/permissions.js';
import { localDateTime, zonedToDate } from '../shared/zoned.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_HOURS = 16;

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Usa una fecha y hora válidas.');
const note = z.string().trim().max(140, 'Usa hasta 140 caracteres.').nullable().optional().transform((value) => value || null);

export const weekSchema = z.object({ from: z.iso.date() });
export const clockSchema = z.object({ action: z.enum(['in', 'out', 'break_start', 'break_end']) });
export const saveShiftSchema = z.object({ userId: z.string().uuid(), startsAt: localTime, endsAt: localTime, note });
export const saveEntrySchema = z.object({
    userId: z.string().uuid(), startedAt: localTime, endedAt: localTime.nullable(),
    breakMinutes: z.number().int('Usa un número entero.').min(0).max(480).default(0), note,
});
export const copyWeekSchema = z.object({ from: z.iso.date(), to: z.iso.date() }).refine((value) => value.from !== value.to, 'Elige otra semana.');

type ShiftRow = typeof restoWorkShifts.$inferSelect;
type EntryRow = typeof restoTimeEntries.$inferSelect;

export type WorkShiftDto = { id: string; userId: string; startsAt: string; endsAt: string; note: string | null };
export type TimeEntryDto = {
    id: string; userId: string; startedAt: string; endedAt: string | null; onBreakSince: string | null;
    breakMinutes: number; workedMinutes: number; note: string | null;
    /** La escribió o corrigió quien administra. */
    edited: boolean;
};
export type TeamWeekDto = {
    members: Array<{ userId: string; name: string; role: RestoRole; active: boolean }>;
    shifts: WorkShiftDto[];
    entries: TimeEntryDto[];
    /** La marca abierta de quien pregunta, aunque sea en otro local. */
    mine: (TimeEntryDto & { locationId: string; locationName: string }) | null;
    canManage: boolean;
};

const minutesBetween = (from: Date, to: Date) => Math.max(0, Math.round((to.getTime() - from.getTime()) / MINUTE));

function toEntryDto(row: EntryRow, now: Date): TimeEntryDto {
    const until = row.breakStartedAt ?? row.endedAt ?? now;
    return {
        id: row.id, userId: row.userId, startedAt: row.startedAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null,
        onBreakSince: row.breakStartedAt?.toISOString() ?? null, breakMinutes: row.breakMinutes,
        workedMinutes: Math.max(0, minutesBetween(row.startedAt, until) - row.breakMinutes), note: row.note, edited: Boolean(row.editedByUserId),
    };
}
const toShiftDto = (row: ShiftRow): WorkShiftDto => ({ id: row.id, userId: row.userId, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), note: row.note });

export async function loadTeamLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId);
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'team')) throw new DomainError('feature_disabled', 'Los turnos del equipo aún no están disponibles para este local.');
    return location;
}

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
/** Siete días de calendario desde esa fecha, en la hora del local. */
function weekRange(location: RestoLocationRow, from: string): { start: Date; end: Date } {
    return { start: zonedToDate(`${from}T00:00`, location.timezone)!, end: zonedToDate(`${addDays(from, 7)}T00:00`, location.timezone)! };
}

export async function getTeamWeek(db: any, actor: RestoActor, location: RestoLocationRow, from: string, now = new Date()): Promise<TeamWeekDto> {
    const canManage = actor.permissions.includes('team:manage');
    const { start, end } = weekRange(location, from);
    const [memberRows, shifts, entries, [open]] = await Promise.all([
        db.select({ userId: users.id, name: users.name, role: accountUsers.role }).from(accountUsers).innerJoin(users, eq(users.id, accountUsers.userId))
            .where(eq(accountUsers.accountId, actor.businessId)).orderBy(asc(users.name), asc(users.id)) as Promise<Array<{ userId: string; name: string; role: string }>>,
        db.select().from(restoWorkShifts).where(and(eq(restoWorkShifts.locationId, location.id), lt(restoWorkShifts.startsAt, end), gte(restoWorkShifts.startsAt, start))).orderBy(asc(restoWorkShifts.startsAt)) as Promise<ShiftRow[]>,
        db.select().from(restoTimeEntries).where(and(
            eq(restoTimeEntries.locationId, location.id), lt(restoTimeEntries.startedAt, end), gte(restoTimeEntries.startedAt, start),
            // Las horas de cada persona las ve ella y quien administra.
            ...(canManage ? [] : [eq(restoTimeEntries.userId, actor.userId)]),
        )).orderBy(asc(restoTimeEntries.startedAt)) as Promise<EntryRow[]>,
        db.select({ entry: restoTimeEntries, locationName: restoLocations.name }).from(restoTimeEntries).innerJoin(restoLocations, eq(restoLocations.id, restoTimeEntries.locationId))
            .where(and(eq(restoTimeEntries.accountId, actor.businessId), eq(restoTimeEntries.userId, actor.userId), isNull(restoTimeEntries.endedAt))).limit(1),
    ]);
    const members: TeamWeekDto['members'] = memberRows.flatMap((row) => {
        const role = restoRoleFromAccountRole(row.role);
        return role ? [{ userId: row.userId, name: row.name || 'Sin nombre', role, active: true }] : [];
    });
    // Quien ya no está en el equipo conserva sus horas de esa semana.
    const known = new Set(members.map((member) => member.userId));
    const gone = [...new Set([...shifts, ...entries].map((row) => row.userId))].filter((id) => !known.has(id));
    if (gone.length > 0) {
        const rows: Array<{ id: string; name: string }> = await db.select({ id: users.id, name: users.name }).from(users).where(or(...gone.map((id) => eq(users.id, id))));
        members.push(...rows.map((row) => ({ userId: row.id, name: row.name || 'Sin nombre', role: 'staff' as const, active: false })));
    }
    return {
        members, shifts: shifts.map(toShiftDto), entries: entries.map((row) => toEntryDto(row, now)),
        mine: open ? { ...toEntryDto(open.entry, now), locationId: open.entry.locationId, locationName: open.locationName } : null,
        canManage,
    };
}

async function assertMember(tx: any, actor: RestoActor, userId: string): Promise<void> {
    const [member] = await tx.select({ role: accountUsers.role }).from(accountUsers).where(and(eq(accountUsers.accountId, actor.businessId), eq(accountUsers.userId, userId))).limit(1);
    if (!member || !restoRoleFromAccountRole(member.role)) throw new DomainError('not_found', 'Esa persona no está en tu equipo.');
}

/** La propia persona marca su entrada, pausas y salida. La hora la pone el servidor. */
export async function clockCommand(tx: any, actor: RestoActor, location: RestoLocationRow, input: z.output<typeof clockSchema>, now = new Date()): Promise<{ value: TimeEntryDto; events: [] }> {
    if (input.action === 'in') {
        const [created]: EntryRow[] = await tx.insert(restoTimeEntries).values({ accountId: actor.businessId, locationId: location.id, userId: actor.userId, startedAt: now }).onConflictDoNothing().returning();
        if (!created) throw new DomainError('conflict', 'Ya marcaste tu entrada. Marca primero la salida.', { reason: 'already_in' });
        return { value: toEntryDto(created, now), events: [] };
    }
    const [open]: EntryRow[] = await tx.select().from(restoTimeEntries)
        .where(and(eq(restoTimeEntries.accountId, actor.businessId), eq(restoTimeEntries.userId, actor.userId), isNull(restoTimeEntries.endedAt))).limit(1).for('update');
    if (!open) throw new DomainError('conflict', 'No has marcado tu entrada.', { reason: 'not_in' });
    const pause = open.breakStartedAt ? minutesBetween(open.breakStartedAt, now) : 0;
    if (input.action === 'break_start' && open.breakStartedAt) throw new DomainError('conflict', 'Ya estás en pausa.');
    if (input.action === 'break_end' && !open.breakStartedAt) throw new DomainError('conflict', 'No estás en pausa.');
    const patch = input.action === 'break_start' ? { breakStartedAt: now } : { breakStartedAt: null, breakMinutes: open.breakMinutes + pause, ...(input.action === 'out' ? { endedAt: now } : {}) };
    const [updated]: EntryRow[] = await tx.update(restoTimeEntries).set(patch).where(eq(restoTimeEntries.id, open.id)).returning();
    return { value: toEntryDto(updated, now), events: [] };
}

function readRange(location: RestoLocationRow, from: string, to: string, fields: [string, string]): { start: Date; end: Date } {
    const start = zonedToDate(from, location.timezone);
    const end = zonedToDate(to, location.timezone);
    const fail = (message: string) => new DomainError('validation', message, { fieldErrors: { [fields[1]]: message } });
    if (!start || !end) throw fail('Usa una fecha y hora válidas.');
    if (end <= start) throw fail('La salida debe ser después de la entrada.');
    if (end.getTime() - start.getTime() > MAX_HOURS * 60 * MINUTE) throw fail(`Un turno puede durar hasta ${MAX_HOURS} horas.`);
    return { start, end };
}

/** Los turnos y horas de una persona se tocan de a uno: dos guardados a la vez no pueden superponerse. */
const lockPerson = (tx: any, userId: string) => tx.select({ id: accountUsers.id }).from(accountUsers).where(eq(accountUsers.userId, userId)).orderBy(asc(accountUsers.id)).for('update');

export async function saveShiftCommand(tx: any, actor: RestoActor, location: RestoLocationRow, id: string | null, input: z.output<typeof saveShiftSchema>): Promise<{ value: WorkShiftDto; events: [] }> {
    requirePermission(actor, 'team:manage');
    await assertMember(tx, actor, input.userId);
    await lockPerson(tx, input.userId);
    const { start, end } = readRange(location, input.startsAt, input.endsAt, ['startsAt', 'endsAt']);
    const [clash]: ShiftRow[] = await tx.select().from(restoWorkShifts).where(and(
        eq(restoWorkShifts.accountId, actor.businessId), eq(restoWorkShifts.userId, input.userId), lt(restoWorkShifts.startsAt, end), gt(restoWorkShifts.endsAt, start),
        ...(id ? [sql`${restoWorkShifts.id} <> ${id}`] : []),
    )).limit(1);
    if (clash) {
        const message = `Se cruza con otro turno de esa persona (${localDateTime(clash.startsAt, location.timezone).slice(11)}–${localDateTime(clash.endsAt, location.timezone).slice(11)}).`;
        throw new DomainError('conflict', message, { reason: 'overlap' });
    }
    const values = { userId: input.userId, startsAt: start, endsAt: end, note: input.note, updatedAt: new Date() };
    const [row]: ShiftRow[] = id
        ? await tx.update(restoWorkShifts).set(values).where(and(eq(restoWorkShifts.id, id), eq(restoWorkShifts.locationId, location.id))).returning()
        : await tx.insert(restoWorkShifts).values({ ...values, accountId: actor.businessId, locationId: location.id, createdByUserId: actor.userId }).returning();
    if (!row) throw new DomainError('not_found', 'No encontramos ese turno.');
    return { value: toShiftDto(row), events: [] };
}

export async function deleteShiftCommand(tx: any, actor: RestoActor, location: RestoLocationRow, id: string): Promise<{ value: { id: string }; events: [] }> {
    requirePermission(actor, 'team:manage');
    await tx.delete(restoWorkShifts).where(and(eq(restoWorkShifts.id, id), eq(restoWorkShifts.locationId, location.id)));
    return { value: { id }, events: [] };
}

/** Repite una semana en otra, a la misma hora de pared. Lo que se cruza con algo ya puesto se omite. */
export async function copyWeekCommand(tx: any, actor: RestoActor, location: RestoLocationRow, input: z.output<typeof copyWeekSchema>): Promise<{ value: { copied: number; skipped: number }; events: [] }> {
    requirePermission(actor, 'team:manage');
    const { start, end } = weekRange(location, input.from);
    const rows: ShiftRow[] = await tx.select().from(restoWorkShifts).where(and(eq(restoWorkShifts.locationId, location.id), gte(restoWorkShifts.startsAt, start), lt(restoWorkShifts.startsAt, end))).orderBy(asc(restoWorkShifts.startsAt));
    const offset = Math.round((Date.parse(input.to) - Date.parse(input.from)) / DAY);
    const move = (at: Date) => { const local = localDateTime(at, location.timezone); return `${addDays(local.slice(0, 10), offset)}${local.slice(10)}`; };
    let copied = 0;
    for (const row of rows) {
        try {
            await tx.transaction((nested: any) => saveShiftCommand(nested, actor, location, null, { userId: row.userId, startsAt: move(row.startsAt), endsAt: move(row.endsAt), note: row.note }));
            copied += 1;
        } catch (error) {
            // Cruce, o alguien que ya no está en el equipo.
            if (!(error instanceof DomainError)) throw error;
        }
    }
    return { value: { copied, skipped: rows.length - copied }, events: [] };
}

/** Corrige o agrega horas a mano. Queda señalado que no la marcó la persona. */
export async function saveEntryCommand(tx: any, actor: RestoActor, location: RestoLocationRow, id: string | null, input: z.output<typeof saveEntrySchema>, now = new Date()): Promise<{ value: TimeEntryDto; events: [] }> {
    requirePermission(actor, 'team:manage');
    if (!id) await assertMember(tx, actor, input.userId);
    await lockPerson(tx, input.userId);
    const start = zonedToDate(input.startedAt, location.timezone);
    const fail = (field: string, message: string) => new DomainError('validation', message, { fieldErrors: { [field]: message } });
    if (!start || start > now) throw fail('startedAt', 'La entrada no puede ser en el futuro.');
    const end = input.endedAt ? readRange(location, input.startedAt, input.endedAt, ['startedAt', 'endedAt']).end : null;
    if (end && end > now) throw fail('endedAt', 'La salida no puede ser en el futuro.');
    if (input.breakMinutes >= minutesBetween(start, end ?? now) && input.breakMinutes > 0) throw fail('breakMinutes', 'La pausa no puede durar más que el turno.');
    const [clash] = await tx.select({ id: restoTimeEntries.id }).from(restoTimeEntries).where(and(
        eq(restoTimeEntries.accountId, actor.businessId), eq(restoTimeEntries.userId, input.userId),
        lt(restoTimeEntries.startedAt, end ?? now), sql`coalesce(${restoTimeEntries.endedAt}, ${now.toISOString()}::timestamptz) > ${start.toISOString()}::timestamptz`,
        ...(id ? [sql`${restoTimeEntries.id} <> ${id}`] : []),
    )).limit(1);
    if (clash) throw new DomainError('conflict', 'Se cruza con otras horas de esa persona.', { reason: 'overlap' });
    const values = { startedAt: start, endedAt: end, breakStartedAt: null, breakMinutes: input.breakMinutes, note: input.note, editedByUserId: actor.userId, editedAt: now };
    const [row]: EntryRow[] = id
        ? await tx.update(restoTimeEntries).set(values).where(and(eq(restoTimeEntries.id, id), eq(restoTimeEntries.locationId, location.id), eq(restoTimeEntries.userId, input.userId))).returning()
        : await tx.insert(restoTimeEntries).values({ ...values, accountId: actor.businessId, locationId: location.id, userId: input.userId }).returning();
    if (!row) throw new DomainError('not_found', 'No encontramos ese registro.');
    return { value: toEntryDto(row, now), events: [] };
}

export async function deleteEntryCommand(tx: any, actor: RestoActor, location: RestoLocationRow, id: string): Promise<{ value: { id: string }; events: [] }> {
    requirePermission(actor, 'team:manage');
    await tx.delete(restoTimeEntries).where(and(eq(restoTimeEntries.id, id), eq(restoTimeEntries.locationId, location.id)));
    return { value: { id }, events: [] };
}

import { and, asc, eq, isNull } from 'drizzle-orm';
import { restoTableCalls, restoTables } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { resolveOrderingTable, type PublicCommandBase } from '../ordering/public.js';
import { parseLocationSettings } from '../shared/flags.js';
import { RESTO_VERTICAL, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { tableCallAttendedV1, tableCalledV1 } from './events.js';
import type { TableCallInput } from './schemas.js';

export type TableCallDto = { id: string; tableId: string; kind: 'waiter' | 'bill'; createdAt: string };
type CallRow = typeof restoTableCalls.$inferSelect;
const toDto = (row: CallRow): TableCallDto => ({ id: row.id, tableId: row.tableId, kind: row.kind, createdAt: row.createdAt.toISOString() });

/** Llamados sin atender, del que más espera al más nuevo. */
export async function openCalls(db: any, locationId: string): Promise<TableCallDto[]> {
    const rows: CallRow[] = await db.select().from(restoTableCalls)
        .where(and(eq(restoTableCalls.locationId, locationId), isNull(restoTableCalls.attendedAt)))
        .orderBy(asc(restoTableCalls.createdAt));
    return rows.map(toDto);
}

/** Tocar varias veces no crea varios llamados: sigue valiendo el primero. */
export async function callFromTableCommand(tx: any, token: string, input: TableCallInput, base: PublicCommandBase): Promise<{ value: TableCallDto; events: DomainEventEnvelope[] }> {
    const { table, location } = await resolveOrderingTable(tx, token);
    if (!parseLocationSettings(location.settings).tableCalls) throw new DomainError('not_found', 'Este local no recibe llamados desde la mesa.');
    const now = base.now ?? new Date();
    const [created]: CallRow[] = await tx.insert(restoTableCalls)
        .values({ accountId: location.accountId, locationId: location.id, tableId: table.id, kind: input.kind, createdAt: now })
        .onConflictDoNothing()
        .returning();
    if (!created) {
        const [open]: CallRow[] = await tx.select().from(restoTableCalls)
            .where(and(eq(restoTableCalls.tableId, table.id), eq(restoTableCalls.kind, input.kind), isNull(restoTableCalls.attendedAt))).limit(1);
        if (!open) throw new DomainError('conflict', 'Inténtalo de nuevo.');
        return { value: toDto(open), events: [] };
    }
    const event = buildEvent(tableCalledV1, {
        actor: { type: 'public' }, vertical: RESTO_VERTICAL, businessId: location.accountId, locationId: location.id,
        correlationId: base.correlationId, causationId: base.causationId, now,
    }, { aggregateId: table.id, payload: { callId: created.id, kind: created.kind, tableName: table.name } });
    await writeOutbox(tx, [event]);
    return { value: toDto(created), events: [event] };
}

/** Marca atendidos los llamados de una mesa. Repetirlo no cambia nada. */
export async function attendCallsCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, tableId: string): Promise<{ value: TableCallDto[]; events: DomainEventEnvelope[] }> {
    requirePermission(actor, 'orders:write');
    const [table] = await tx.select({ id: restoTables.id }).from(restoTables)
        .where(and(eq(restoTables.id, tableId), eq(restoTables.locationId, location.id))).limit(1);
    if (!table) throw new DomainError('not_found', 'No encontramos esa mesa.');
    const rows: CallRow[] = await tx.update(restoTableCalls)
        .set({ attendedAt: context.now ?? new Date(), attendedByUserId: actor.userId })
        .where(and(eq(restoTableCalls.tableId, tableId), isNull(restoTableCalls.attendedAt)))
        .returning();
    const events = rows.length === 0 ? [] : [buildEvent(tableCallAttendedV1, { ...context, locationId: location.id }, { aggregateId: tableId, payload: { callIds: rows.map((row) => row.id) } })];
    if (events.length > 0) await writeOutbox(tx, events);
    return { value: await openCalls(tx, location.id), events };
}

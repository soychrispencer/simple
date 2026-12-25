import { desc, eq, inArray, or } from 'drizzle-orm';
import { restoLocations, restoStockTransfers, type RestoTransferLine, type RestoTransferStatus } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { nameOf, userNames } from '../shared/users.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { transferCancelledV1, transferReceivedV1, transferSentV1 } from './events.js';
import type { ReceiveTransferInput, SendTransferInput } from './schemas.js';
import { assertIngredients, averageCost } from './service.js';
import { lockStock, moveStock, round3, tracksStock } from './stock.js';

type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };
type TransferRow = typeof restoStockTransfers.$inferSelect;

export type TransferDto = {
    id: string;
    /** Visto desde el local que consulta. */
    direction: 'out' | 'in';
    otherLocation: string;
    status: RestoTransferStatus;
    lines: Array<Pick<RestoTransferLine, 'ingredientId' | 'name' | 'unit' | 'quantity' | 'received'>>;
    note: string | null;
    sentBy: string | null;
    sentAt: string;
    closedBy: string | null;
    closedAt: string | null;
};

async function toDtos(db: any, location: RestoLocationRow, rows: TransferRow[]): Promise<TransferDto[]> {
    if (rows.length === 0) return [];
    const other = (row: TransferRow) => (row.fromLocationId === location.id ? row.toLocationId : row.fromLocationId);
    const [locations, names] = await Promise.all([
        db.select({ id: restoLocations.id, name: restoLocations.name }).from(restoLocations).where(inArray(restoLocations.id, [...new Set(rows.map(other))])),
        userNames(db, rows.flatMap((row) => [row.sentByUserId, row.closedByUserId])),
    ]);
    return rows.map((row) => ({
        id: row.id,
        direction: row.fromLocationId === location.id ? 'out' : 'in',
        otherLocation: locations.find((item: { id: string }) => item.id === other(row))?.name ?? '',
        status: row.status,
        // El costo viaja con la mercadería, pero no todos pueden verlo.
        lines: row.lines.map(({ ingredientId, name, unit, quantity, received }) => ({ ingredientId, name, unit, quantity, received })),
        note: row.note,
        sentBy: nameOf(names, row.sentByUserId),
        sentAt: row.sentAt.toISOString(),
        closedBy: nameOf(names, row.closedByUserId),
        closedAt: row.closedAt?.toISOString() ?? null,
    }));
}

export async function listTransfers(db: any, location: RestoLocationRow): Promise<TransferDto[]> {
    const rows: TransferRow[] = await db.select().from(restoStockTransfers)
        .where(or(eq(restoStockTransfers.fromLocationId, location.id), eq(restoStockTransfers.toLocationId, location.id)))
        .orderBy(desc(restoStockTransfers.sentAt)).limit(50);
    return toDtos(db, location, rows);
}

export async function sendTransferCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: SendTransferInput): Promise<CommandOutput<TransferDto>> {
    requirePermission(actor, 'stock:write');
    if (input.toLocationId === location.id) throw new DomainError('validation', 'Elige otro local.', { fieldErrors: { toLocationId: 'Elige otro local.' } });
    const target = await loadLocationForActor(tx, actor, input.toLocationId);
    if (!tracksStock(target)) throw new DomainError('precondition_failed', `Primero activa el inventario en ${target.name}.`);
    if (target.currency !== location.currency) throw new DomainError('precondition_failed', 'Ambos locales deben usar la misma moneda.');
    const ingredients = await assertIngredients(tx, actor, input.items.map((item) => item.ingredientId));
    const locked = await lockStock(tx, location.id, input.items.map((item) => item.ingredientId));
    const lines = input.items.map((item): RestoTransferLine => {
        const ingredient = ingredients.get(item.ingredientId)!;
        return { ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, quantity: item.quantity, unitCostMinor: locked.get(ingredient.id)!.unitCostMinor, received: null };
    });
    const [row] = await tx.insert(restoStockTransfers).values({
        accountId: actor.businessId, fromLocationId: location.id, toLocationId: target.id, lines, note: input.note, sentByUserId: actor.userId, sentAt: context.now ?? new Date(),
    }).returning();
    const events = [
        buildEvent(transferSentV1, context, { aggregateId: row.id, payload: { label: target.name, lines: lines.length } }),
        ...await moveStock(tx, context, location, lines.map((line) => ({ ingredientId: line.ingredientId, quantity: -line.quantity })), { kind: 'transfer_out', reason: `A ${target.name}`.slice(0, 120), userId: actor.userId }, { locked }),
    ];
    await writeOutbox(tx, events);
    return { value: (await toDtos(tx, location, [row]))[0], events };
}

/** Bloquea el traslado: recibirlo y cancelarlo a la vez no puede contar dos veces. */
async function openTransfer(tx: any, actor: RestoActor, location: RestoLocationRow, transferId: string, side: 'fromLocationId' | 'toLocationId'): Promise<TransferRow> {
    const [row]: TransferRow[] = await tx.select().from(restoStockTransfers).where(eq(restoStockTransfers.id, transferId)).limit(1).for('update');
    if (!row || row.accountId !== actor.businessId || row[side] !== location.id) throw new DomainError('not_found', 'No encontramos ese traslado.');
    if (row.status !== 'sent') throw new DomainError('conflict', row.status === 'received' ? 'Este traslado ya se recibió.' : 'Este traslado se canceló.');
    return row;
}

/** Entra todo lo enviado y lo que no llegó sale como merma: así la pérdida se ve en Finanzas. */
export async function receiveTransferCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, transferId: string, input: ReceiveTransferInput): Promise<CommandOutput<TransferDto>> {
    requirePermission(actor, 'stock:write');
    const row = await openTransfer(tx, actor, location, transferId, 'toLocationId');
    const counted = new Map(input.items.map((item) => [item.ingredientId, item.received]));
    if (input.items.some((item) => !row.lines.some((line) => line.ingredientId === item.ingredientId))) throw new DomainError('validation', 'Ese ingrediente no viene en el traslado.');
    const lines = row.lines.map((line) => ({ ...line, received: counted.get(line.ingredientId) ?? line.quantity }));
    const over = lines.find((line) => line.received > line.quantity);
    if (over) throw new DomainError('validation', `Llegó más ${over.name} de lo enviado. Recibe lo enviado y ajusta el resto con un conteo.`, { fieldErrors: { [over.ingredientId]: 'Es más de lo enviado.' } });
    const [origin] = await tx.select({ name: restoLocations.name }).from(restoLocations).where(eq(restoLocations.id, row.fromLocationId)).limit(1);
    const locked = await lockStock(tx, location.id, lines.map((line) => line.ingredientId));
    const costs = new Map(lines.flatMap((line): Array<[string, number]> => {
        const stock = locked.get(line.ingredientId)!;
        return line.unitCostMinor === null ? [] : [[line.ingredientId, averageCost(stock.onHand, stock.unitCostMinor, line.quantity, line.quantity * line.unitCostMinor)]];
    }));
    const missing = lines.map((line) => ({ ingredientId: line.ingredientId, quantity: -round3(line.quantity - line.received) })).filter((item) => item.quantity !== 0);
    const [updated] = await tx.update(restoStockTransfers).set({ status: 'received', lines, closedByUserId: actor.userId, closedAt: context.now ?? new Date() })
        .where(eq(restoStockTransfers.id, row.id)).returning();
    const events = [
        buildEvent(transferReceivedV1, context, { aggregateId: row.id, payload: { label: origin.name, lines: lines.length, missing: missing.length } }),
        ...await moveStock(tx, context, location, lines.map((line) => ({ ingredientId: line.ingredientId, quantity: line.quantity })), { kind: 'transfer_in', reason: `Desde ${origin.name}`.slice(0, 120), userId: actor.userId }, { locked, costs }),
        ...await moveStock(tx, context, location, missing, { kind: 'waste', reason: 'No llegó en el traslado', userId: actor.userId }),
    ];
    await writeOutbox(tx, events);
    return { value: (await toDtos(tx, location, [updated]))[0], events };
}

/** Solo quien lo envió, y solo mientras no se recibe: la mercadería vuelve a sus existencias. */
export async function cancelTransferCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, transferId: string): Promise<CommandOutput<TransferDto>> {
    requirePermission(actor, 'stock:write');
    const row = await openTransfer(tx, actor, location, transferId, 'fromLocationId');
    const [updated] = await tx.update(restoStockTransfers).set({ status: 'cancelled', closedByUserId: actor.userId, closedAt: context.now ?? new Date() })
        .where(eq(restoStockTransfers.id, row.id)).returning();
    const [dto] = await toDtos(tx, location, [updated]);
    const events = [
        buildEvent(transferCancelledV1, context, { aggregateId: row.id, payload: { label: dto.otherLocation } }),
        ...await moveStock(tx, context, location, row.lines.map((line) => ({ ingredientId: line.ingredientId, quantity: line.quantity })), { kind: 'transfer_out', reason: 'Traslado cancelado', userId: actor.userId }),
    ];
    await writeOutbox(tx, events);
    return { value: dto, events };
}

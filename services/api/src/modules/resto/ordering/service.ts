import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, notInArray, or, sql } from 'drizzle-orm';
import { restoChannelOrders, restoOrderItems, restoOrders, restoTables, type RestoChannelState, type RestoDeliveryStatus, type RestoOrderItemModifier, type RestoOrderSource, type RestoOrderStatus, type RestoTableShape } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { ACTIVE_DELIVERY_STATUSES, loadDispatches, lockDispatchOf, toDeliveryDto, type DeliveryDto, type DispatchRow } from '../delivery/store.js';
import { releaseBenefits } from '../customers/benefits.js';
import { upcomingByTable } from '../customers/reservations.js';
import { cancelPendingLinks, paidQuantities, releasePlatformPayments } from '../settlement/ledger.js';
import { dueOf, spreadDiscount } from '../settlement/split.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { nameOf, userNames } from '../shared/users.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import {
    orderAcceptedV1,
    orderCancelledV1,
    orderClosedV1,
    orderDiscountedV1,
    orderFiredV1,
    orderMovedV1,
    orderProgressedV1,
    orderReadyV1,
    orderRecalledV1,
    orderServedV1,
    tableArchivedV1,
    tableCreatedV1,
    tableQrRegeneratedV1,
    tableUpdatedV1,
} from './events.js';
import { canTransition, isFinalStatus, transitionTimestamps } from './lifecycle.js';
import { computeTotals } from './pricing.js';
import { applyPrep, prepOf, type PrepMap } from './prep.js';
import { returnPortions } from '../catalog/portions.js';
import type {
    ArrangeTablesInput,
    CancelOrderInput,
    CloseOrderInput,
    CloseTableInput,
    CreateTableInput,
    CreateTablesBatchInput,
    DiscountOrdersInput,
    MoveTableInput,
    OrderVersionInput,
    PrepInput,
    TableVersionInput,
    UpdateTableInput,
} from './schemas.js';

type TableRow = typeof restoTables.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;
type OrderItemRow = typeof restoOrderItems.$inferSelect;
type CommandOutput<T> = { value: T; events: DomainEventEnvelope[] };

export const OPEN_ORDER_STATUSES: readonly RestoOrderStatus[] = ['received', 'preparing', 'ready', 'served'];

/** Token opaco de 24 caracteres (144 bits) para QR y seguimiento. */
export function newPublicToken(): string {
    return randomBytes(18).toString('base64url');
}

function isUniqueViolation(error: unknown): boolean {
    const candidate = error as { code?: string; cause?: { code?: string } };
    return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

function duplicateNameError(name: string): DomainError {
    return new DomainError('conflict', `Ya tienes una mesa llamada "${name}".`, { fieldErrors: { name: 'Ese nombre ya existe.' } });
}

// ── DTOs ─────────────────────────────────────────────────────────────────────

/**
 * `free`: sin pedidos abiertos · `ready`: hay algo listo para llevar ·
 * `new_order`: hay pedidos sin tomar · `occupied`: pedidos en curso ·
 * `to_collect`: todo servido y falta cobrar · `paid`: todo servido y pagado.
 * Si coinciden varios manda ese orden: lo listo se enfría. Los dos últimos solo
 * existen con la caja activa (`settlement`).
 */
export type TableState = 'free' | 'ready' | 'new_order' | 'occupied' | 'to_collect' | 'paid';

export type TableDto = {
    id: string;
    name: string;
    zone: string | null;
    capacity: number | null;
    position: number;
    publicToken: string;
    version: number;
    state: TableState;
    openOrders: number;
    openTotalMinor: number;
    /** De los pedidos abiertos, lo que falta cobrar. */
    unpaidTotalMinor: number;
    /** Desde cuándo la mesa tiene pedidos abiertos (el más antiguo). */
    openSince: string | null;
    /** Lugar en el plano. `x` e `y` nulos: todavía sin ubicar. */
    floor: { x: number | null; y: number | null; w: number; h: number; shape: RestoTableShape };
    /** Próxima reserva de la mesa, dentro de tres horas. */
    nextReservation: { name: string; partySize: number; startsAt: string } | null;
};

export type OrderItemDto = {
    id: string;
    name: string;
    quantity: number;
    unitPriceMinor: number;
    lineTotalMinor: number;
    modifiers: RestoOrderItemModifier[];
    note: string | null;
};

/** `counter`: para comer en el local, sin mesa · `takeaway`: para llevar. */
export type RestoOrderChannel = 'table' | 'delivery' | 'counter' | 'takeaway';

export type OrderDto = {
    id: string;
    number: number;
    channel: RestoOrderChannel;
    status: RestoOrderStatus;
    table: { id: string | null; name: string } | null;
    customerName: string | null;
    customerPhone: string | null;
    /** Tótem, app de delivery o API; null = la carta o el equipo. */
    source: RestoOrderSource | null;
    /** Pedido de una app de delivery: su número allá y si alcanzamos a avisarle. */
    app: { displayId: string; state: RestoChannelState; acceptBy: string; error: string | null } | null;
    /** Ficha del cliente, si tiene. */
    customerId: string | null;
    /** Hora elegida para retirar; null = lo antes posible. */
    scheduledFor: string | null;
    note: string | null;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    deliveryFeeMinor: number;
    discountMinor: number;
    discountReason: string | null;
    /** Productos menos descuento, más reparto. */
    totalMinor: number;
    paidMinor: number;
    /** Lo que falta cobrar. */
    dueMinor: number;
    /** Quién del equipo lo tomó; null si pidió el cliente. */
    takenBy: string | null;
    itemCount: number;
    version: number;
    /** Tiempo del servicio; `held` = espera a que lo marchen. */
    course: number;
    held: boolean;
    firedAt: string | null;
    placedAt: string;
    acceptedAt: string | null;
    readyAt: string | null;
    servedAt: string | null;
    paidAt: string | null;
    closedAt: string | null;
    cancelledAt: string | null;
    cancelReason: string | null;
    /** Solo en pedidos con despacho. */
    delivery: DeliveryDto | null;
    /** `prep`: avance por estación (`main` = cocina). */
    items: Array<OrderItemDto & { paidQuantity: number; prep: PrepMap }>;
};

/** Datos de otras tablas que acompañan a un pedido. */
type OrderExtras = { names: Map<string, string>; paidItems: Map<string, number>; apps: Map<string, NonNullable<OrderDto['app']>> };

async function loadApps(dbOrTx: any, rows: OrderRow[]): Promise<OrderExtras['apps']> {
    const ids = rows.filter((row) => row.source === 'uber_eats' || row.source === 'rappi').map((row) => row.id);
    if (ids.length === 0) return new Map();
    const links: Array<typeof restoChannelOrders.$inferSelect> = await dbOrTx.select().from(restoChannelOrders).where(inArray(restoChannelOrders.orderId, ids));
    return new Map(links.map((link) => [link.orderId, { displayId: link.displayId, state: link.state, acceptBy: link.acceptBy.toISOString(), error: link.lastError }]));
}

async function loadOrderExtras(dbOrTx: any, rows: OrderRow[]): Promise<OrderExtras> {
    // Solo una cuenta a medio pagar puede tener productos ya pagados que mostrar.
    const partial = rows.filter((row) => row.paidMinor > 0 && dueOf(row) > 0).map((row) => row.id);
    return { names: await userNames(dbOrTx, rows.map((row) => row.createdByUserId)), paidItems: await paidQuantities(dbOrTx, partial), apps: await loadApps(dbOrTx, rows) };
}

export function toOrderItemDto(row: OrderItemRow): OrderItemDto {
    return {
        id: row.id,
        name: row.name,
        quantity: row.quantity,
        unitPriceMinor: row.unitPriceMinor,
        lineTotalMinor: row.lineTotalMinor,
        modifiers: (row.modifiers ?? []) as RestoOrderItemModifier[],
        note: row.note,
    };
}

function toOrderDto(row: OrderRow, items: OrderItemRow[], dispatch: DispatchRow | null, extras: OrderExtras): OrderDto {
    const prep = prepOf(row.status as RestoOrderStatus, items);
    return {
        id: row.id,
        number: row.number,
        channel: row.channel as RestoOrderChannel,
        status: row.status as RestoOrderStatus,
        table: row.tableName ? { id: row.tableId, name: row.tableName } : null,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        source: row.source,
        app: extras.apps.get(row.id) ?? null,
        customerId: row.customerId,
        scheduledFor: row.scheduledFor?.toISOString() ?? null,
        note: row.note,
        currency: row.currency,
        pricesIncludeTax: row.pricesIncludeTax,
        subtotalMinor: row.subtotalMinor,
        taxMinor: row.taxMinor,
        deliveryFeeMinor: row.deliveryFeeMinor,
        discountMinor: row.discountMinor,
        discountReason: row.discountReason,
        totalMinor: row.totalMinor,
        paidMinor: row.paidMinor,
        dueMinor: dueOf(row),
        takenBy: nameOf(extras.names, row.createdByUserId),
        itemCount: row.itemCount,
        version: row.version,
        course: row.course,
        held: row.held,
        firedAt: row.firedAt?.toISOString() ?? null,
        placedAt: row.placedAt.toISOString(),
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        readyAt: row.readyAt?.toISOString() ?? null,
        servedAt: row.servedAt?.toISOString() ?? null,
        paidAt: row.paidAt?.toISOString() ?? null,
        closedAt: row.closedAt?.toISOString() ?? null,
        cancelledAt: row.cancelledAt?.toISOString() ?? null,
        cancelReason: row.cancelReason,
        delivery: dispatch ? toDeliveryDto(dispatch) : null,
        items: items.map((item) => ({ ...toOrderItemDto(item), paidQuantity: extras.paidItems.get(item.id) ?? 0, prep: prep.get(item.id)! })),
    };
}

export async function loadOrderItems(dbOrTx: any, orderIds: string[]): Promise<Map<string, OrderItemRow[]>> {
    const byOrder = new Map<string, OrderItemRow[]>();
    if (orderIds.length === 0) return byOrder;
    const rows: OrderItemRow[] = await dbOrTx.select().from(restoOrderItems)
        .where(inArray(restoOrderItems.orderId, orderIds))
        .orderBy(asc(restoOrderItems.position));
    for (const row of rows) {
        const list = byOrder.get(row.orderId) ?? [];
        list.push(row);
        byOrder.set(row.orderId, list);
    }
    return byOrder;
}

export async function orderView(dbOrTx: any, row: OrderRow): Promise<OrderDto> {
    const items = await loadOrderItems(dbOrTx, [row.id]);
    const dispatches = row.channel === 'delivery' ? await loadDispatches(dbOrTx, [row.id]) : null;
    return toOrderDto(row, items.get(row.id) ?? [], dispatches?.get(row.id) ?? null, await loadOrderExtras(dbOrTx, [row]));
}

// ── Local y gating ───────────────────────────────────────────────────────────

/** Carga el local del actor y exige que el módulo de pedidos esté liberado en él. */
export async function loadOrderingLocation(
    dbOrTx: any,
    actor: RestoActor,
    locationId: string,
    options: { forUpdate?: boolean } = {},
): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId, options);
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'ordering')) {
        throw new DomainError('feature_disabled', 'Las mesas y pedidos aún no están disponibles para este local.');
    }
    return location;
}

// ── Mesas: lecturas ──────────────────────────────────────────────────────────

export async function listTables(db: any, location: RestoLocationRow): Promise<TableDto[]> {
    const tables: TableRow[] = await db.select().from(restoTables)
        .where(and(eq(restoTables.locationId, location.id), eq(restoTables.status, 'active')))
        .orderBy(asc(restoTables.position), asc(restoTables.createdAt));
    const stats: Array<{ tableId: string; open: number; fresh: number; ready: number; pending: number; total: number; unpaid: number; since: Date | string | null }> = await db.select({
        tableId: restoOrders.tableId,
        open: sql<number>`count(*)::int`,
        fresh: sql<number>`count(*) filter (where ${restoOrders.status} = 'received' and not ${restoOrders.held})::int`,
        ready: sql<number>`count(*) filter (where ${restoOrders.status} = 'ready')::int`,
        pending: sql<number>`count(*) filter (where ${restoOrders.status} <> 'served')::int`,
        total: sql<number>`coalesce(sum(${restoOrders.totalMinor}), 0)::int`,
        unpaid: sql<number>`coalesce(sum(greatest(${restoOrders.totalMinor} - ${restoOrders.paidMinor}, 0)), 0)::int`,
        since: sql<Date | string | null>`min(${restoOrders.placedAt})`,
    })
        .from(restoOrders)
        .where(and(eq(restoOrders.locationId, location.id), inArray(restoOrders.status, [...OPEN_ORDER_STATUSES])))
        .groupBy(restoOrders.tableId);
    const byTable = new Map(stats.filter((row) => row.tableId).map((row) => [row.tableId, row]));

    const settles = isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement');
    const reserved = isRestoFeatureEnabled(parseLocationSettings(location.settings), 'customers') ? await upcomingByTable(db, location.id) : null;
    return tables.map((table) => {
        const stat = byTable.get(table.id);
        const state: TableState = !stat ? 'free'
            : stat.ready > 0 ? 'ready'
                : stat.fresh > 0 ? 'new_order'
                    : !settles || stat.pending > 0 ? 'occupied'
                        : stat.unpaid > 0 ? 'to_collect' : 'paid';
        const since = stat?.since ? new Date(stat.since).toISOString() : null;
        return {
            id: table.id,
            name: table.name,
            zone: table.zone,
            capacity: table.capacity,
            position: table.position,
            publicToken: table.publicToken,
            version: table.version,
            state,
            openOrders: stat?.open ?? 0,
            openTotalMinor: stat?.total ?? 0,
            unpaidTotalMinor: stat?.unpaid ?? 0,
            openSince: since,
            floor: { x: table.floorX, y: table.floorY, w: table.floorW, h: table.floorH, shape: table.shape },
            nextReservation: reserved?.get(table.id) ?? null,
        };
    });
}

async function tableView(dbOrTx: any, location: RestoLocationRow, tableId: string): Promise<TableDto> {
    const tables = await listTables(dbOrTx, location);
    const match = tables.find((table) => table.id === tableId);
    if (!match) throw new DomainError('not_found', 'No encontramos esa mesa.');
    return match;
}

async function loadTableForUpdate(tx: any, location: RestoLocationRow, tableId: string): Promise<TableRow> {
    const [row] = await tx.select().from(restoTables)
        .where(and(eq(restoTables.id, tableId), eq(restoTables.locationId, location.id)))
        .limit(1)
        .for('update');
    if (!row || row.status !== 'active') throw new DomainError('not_found', 'No encontramos esa mesa.');
    return row;
}

async function assertTableVersion(tx: any, location: RestoLocationRow, row: TableRow, expectedVersion: number): Promise<void> {
    if (row.version === expectedVersion) return;
    throw new DomainError('version_conflict', 'La mesa cambió en otro dispositivo. Revisa los datos actualizados.', {
        table: await tableView(tx, location, row.id),
    });
}

// ── Mesas: commands ──────────────────────────────────────────────────────────

async function nextTablePosition(tx: any, locationId: string): Promise<number> {
    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoTables.position}) + 1, 0)::int` })
        .from(restoTables)
        .where(and(eq(restoTables.locationId, locationId), eq(restoTables.status, 'active')));
    return next;
}

export async function createTableCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CreateTableInput,
): Promise<CommandOutput<TableDto>> {
    requirePermission(actor, 'location:manage');
    const position = await nextTablePosition(tx, location.id);
    let row: TableRow;
    try {
        [row] = await tx.insert(restoTables).values({
            accountId: actor.businessId,
            locationId: location.id,
            name: input.name,
            zone: input.zone ?? null,
            capacity: input.capacity ?? null,
            publicToken: newPublicToken(),
            position,
        }).returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw duplicateNameError(input.name);
        throw error;
    }
    const event = buildEvent(tableCreatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { name: row.name, zone: row.zone },
    });
    await writeOutbox(tx, [event]);
    return { value: await tableView(tx, location, row.id), events: [event] };
}

/** Crea "Mesa 1…N" de una vez; omite los nombres que ya existen en el local. */
export async function createTablesBatchCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: CreateTablesBatchInput,
): Promise<CommandOutput<TableDto[]>> {
    requirePermission(actor, 'location:manage');
    const names = Array.from({ length: input.count }, (_, index) => `${input.prefix} ${input.from + index}`);
    const existing: Array<{ name: string }> = await tx.select({ name: restoTables.name }).from(restoTables)
        .where(and(eq(restoTables.locationId, location.id), eq(restoTables.status, 'active')));
    const taken = new Set(existing.map((row) => row.name.toLowerCase()));
    const fresh = names.filter((name) => !taken.has(name.toLowerCase()));
    if (fresh.length === 0) {
        throw new DomainError('conflict', 'Esas mesas ya existen.', { fieldErrors: { from: 'Esas mesas ya existen.' } });
    }
    const start = await nextTablePosition(tx, location.id);
    const rows: TableRow[] = await tx.insert(restoTables).values(fresh.map((name, index) => ({
        accountId: actor.businessId,
        locationId: location.id,
        name,
        zone: input.zone ?? null,
        capacity: input.capacity ?? null,
        publicToken: newPublicToken(),
        position: start + index,
    }))).returning();
    const events = rows.map((row) => buildEvent(tableCreatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { name: row.name, zone: row.zone },
    }));
    await writeOutbox(tx, events);
    const created = new Set(rows.map((row) => row.id));
    return { value: (await listTables(tx, location)).filter((table) => created.has(table.id)), events };
}

/** Guarda el plano: solo cambia las mesas que se movieron. El último que guarda manda. */
export async function arrangeTablesCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: ArrangeTablesInput): Promise<CommandOutput<TableDto[]>> {
    requirePermission(actor, 'location:manage');
    const places = new Map(input.tables.map((table) => [table.id, table]));
    const rows: TableRow[] = await tx.select().from(restoTables)
        .where(and(eq(restoTables.locationId, location.id), eq(restoTables.status, 'active'), inArray(restoTables.id, [...places.keys()])))
        .orderBy(asc(restoTables.id)).for('update');
    if (rows.length !== places.size) throw new DomainError('conflict', 'Una de las mesas ya no existe. Recarga el plano.');
    const events: DomainEventEnvelope[] = [];
    for (const row of rows) {
        const { x, y, w, h, shape } = places.get(row.id)!;
        const from = { x: row.floorX, y: row.floorY, w: row.floorW, h: row.floorH, shape: row.shape };
        const to = { x, y, w, h, shape };
        if (JSON.stringify(from) === JSON.stringify(to)) continue;
        await tx.update(restoTables).set({ floorX: x, floorY: y, floorW: w, floorH: h, shape, version: row.version + 1, updatedAt: context.now ?? new Date() }).where(eq(restoTables.id, row.id));
        events.push(buildEvent(tableUpdatedV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { changes: { floor: { from, to } }, version: row.version + 1 } }));
    }
    await writeOutbox(tx, events);
    return { value: await listTables(tx, location), events };
}

export async function updateTableCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    tableId: string,
    input: UpdateTableInput,
): Promise<CommandOutput<TableDto>> {
    requirePermission(actor, 'location:manage');
    const row = await loadTableForUpdate(tx, location, tableId);
    await assertTableVersion(tx, location, row, input.expectedVersion);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const patch: Partial<TableRow> = {};
    if (input.name !== undefined && input.name !== row.name) {
        changes.name = { from: row.name, to: input.name };
        patch.name = input.name;
    }
    if (input.zone !== undefined && input.zone !== row.zone) {
        changes.zone = { from: row.zone, to: input.zone };
        patch.zone = input.zone;
    }
    if (input.capacity !== undefined && input.capacity !== row.capacity) {
        changes.capacity = { from: row.capacity, to: input.capacity };
        patch.capacity = input.capacity;
    }
    if (Object.keys(changes).length === 0) return { value: await tableView(tx, location, row.id), events: [] };

    try {
        await tx.update(restoTables)
            .set({ ...patch, version: row.version + 1, updatedAt: new Date() })
            .where(eq(restoTables.id, row.id));
    } catch (error) {
        if (isUniqueViolation(error)) throw duplicateNameError(input.name ?? row.name);
        throw error;
    }
    const event = buildEvent(tableUpdatedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { changes, version: row.version + 1 },
    });
    await writeOutbox(tx, [event]);
    return { value: await tableView(tx, location, row.id), events: [event] };
}

async function countOpenOrders(tx: any, tableId: string): Promise<number> {
    const [{ count }] = await tx.select({ count: sql<number>`count(*)::int` }).from(restoOrders)
        .where(and(eq(restoOrders.tableId, tableId), inArray(restoOrders.status, [...OPEN_ORDER_STATUSES])));
    return count;
}

export async function archiveTableCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    tableId: string,
    input: TableVersionInput,
): Promise<CommandOutput<{ id: string }>> {
    requirePermission(actor, 'location:manage');
    const row = await loadTableForUpdate(tx, location, tableId);
    await assertTableVersion(tx, location, row, input.expectedVersion);
    if (await countOpenOrders(tx, row.id) > 0) {
        throw new DomainError('conflict', 'La mesa tiene pedidos abiertos. Ciérralos antes de eliminarla.');
    }
    await tx.update(restoTables)
        .set({ status: 'archived', version: row.version + 1, updatedAt: new Date() })
        .where(eq(restoTables.id, row.id));
    const event = buildEvent(tableArchivedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: row.version + 1 },
    });
    await writeOutbox(tx, [event]);
    return { value: { id: row.id }, events: [event] };
}

export async function regenerateTableQrCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    tableId: string,
    input: TableVersionInput,
): Promise<CommandOutput<TableDto>> {
    requirePermission(actor, 'location:manage');
    const row = await loadTableForUpdate(tx, location, tableId);
    await assertTableVersion(tx, location, row, input.expectedVersion);
    await tx.update(restoTables)
        .set({ publicToken: newPublicToken(), version: row.version + 1, updatedAt: new Date() })
        .where(eq(restoTables.id, row.id));
    const event = buildEvent(tableQrRegeneratedV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: row.version + 1 },
    });
    await writeOutbox(tx, [event]);
    return { value: await tableView(tx, location, row.id), events: [event] };
}

// ── Pedidos: lecturas ────────────────────────────────────────────────────────

/** Pedidos abiertos del local, más los cerrados o anulados en las últimas 12 horas. */
export async function listOrders(db: any, location: RestoLocationRow): Promise<OrderDto[]> {
    const since = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const rows: OrderRow[] = await db.select().from(restoOrders)
        .where(and(
            eq(restoOrders.locationId, location.id),
            or(
                inArray(restoOrders.status, [...OPEN_ORDER_STATUSES]),
                and(notInArray(restoOrders.status, [...OPEN_ORDER_STATUSES]), gte(restoOrders.updatedAt, since)),
            ),
        ))
        .orderBy(desc(restoOrders.placedAt))
        .limit(200);
    const items = await loadOrderItems(db, rows.map((row) => row.id));
    const dispatches = await loadDispatches(db, rows.filter((row) => row.channel === 'delivery').map((row) => row.id));
    const extras = await loadOrderExtras(db, rows);
    return rows.map((row) => toOrderDto(row, items.get(row.id) ?? [], dispatches.get(row.id) ?? null, extras));
}

// ── Pedidos: commands ────────────────────────────────────────────────────────

export async function loadOrderForUpdate(tx: any, location: RestoLocationRow, orderId: string): Promise<OrderRow> {
    const [row] = await tx.select().from(restoOrders)
        .where(and(eq(restoOrders.id, orderId), eq(restoOrders.locationId, location.id)))
        .limit(1)
        .for('update');
    if (!row) throw new DomainError('not_found', 'No encontramos ese pedido.');
    return row;
}

async function assertOrderVersion(tx: any, row: OrderRow, expectedVersion: number): Promise<void> {
    if (row.version === expectedVersion) return;
    throw new DomainError('version_conflict', 'El pedido cambió en otro dispositivo. Revisa los datos actualizados.', {
        order: await orderView(tx, row),
    });
}

function finalStateError(row: OrderRow): DomainError {
    const label = row.status === 'cancelled' ? 'anulado' : 'cerrado';
    return new DomainError('conflict', `El pedido #${row.number} ya está ${label}.`);
}

type OrderStatusEvent = typeof orderAcceptedV1 | typeof orderReadyV1 | typeof orderRecalledV1 | typeof orderServedV1 | typeof orderClosedV1;

/** Único punto que cambia el estado de un pedido: valida, fija las horas y arma el evento. */
export async function transitionOrderRow(
    tx: any,
    context: CommandContext,
    location: RestoLocationRow,
    row: OrderRow,
    to: RestoOrderStatus,
    definition: OrderStatusEvent,
): Promise<{ updated: OrderRow; event: DomainEventEnvelope }> {
    const from = row.status as RestoOrderStatus;
    if (isFinalStatus(from)) throw finalStateError(row);
    if (!canTransition(from, to)) {
        throw new DomainError('conflict', `El pedido #${row.number} ya avanzó y no puede volver a ese estado.`);
    }
    const now = context.now ?? new Date();
    const [updated]: OrderRow[] = await tx.update(restoOrders)
        .set({ status: to, ...transitionTimestamps(row, to, now), ...(row.held ? { held: false, firedAt: now } : {}), version: row.version + 1, updatedAt: now })
        .where(eq(restoOrders.id, row.id))
        .returning();
    const event = buildEvent(definition, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: updated.version, from },
    });
    return { updated, event };
}

/**
 * Con la caja activa, cerrar un pedido sin cobrar es dar la venta por perdida: lo
 * decide quien administra el local, no el equipo, y hay que pedirlo a propósito.
 */
function assertCanClose(actor: RestoActor, location: RestoLocationRow, rows: OrderRow[], allowUnpaid: boolean): void {
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) return;
    const unpaidTotalMinor = rows.reduce((sum, row) => sum + dueOf(row), 0);
    if (unpaidTotalMinor === 0) return;
    if (allowUnpaid) {
        requirePermission(actor, 'location:manage');
        return;
    }
    throw new DomainError('precondition_failed', 'Falta cobrar esta cuenta. Cóbrala antes de cerrarla.', { reason: 'unpaid', unpaidTotalMinor });
}

/**
 * Sin mesa que liberar, un pedido de mostrador o para llevar termina solo cuando
 * está entregado y no debe nada. Quien llama ya bloqueó los pedidos y guarda los eventos.
 */
export async function closeSettledCounterOrders(tx: any, context: CommandContext, location: RestoLocationRow, orderIds: string[]): Promise<DomainEventEnvelope[]> {
    if (orderIds.length === 0) return [];
    const settles = isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement');
    const rows: OrderRow[] = await tx.select().from(restoOrders)
        .where(and(inArray(restoOrders.id, orderIds), inArray(restoOrders.channel, ['counter', 'takeaway']), eq(restoOrders.status, 'served')))
        .orderBy(asc(restoOrders.id));
    const events: DomainEventEnvelope[] = [];
    for (const row of rows) {
        if (settles && dueOf(row) > 0) continue;
        events.push((await transitionOrderRow(tx, context, location, row, 'closed', orderClosedV1)).event);
    }
    return events;
}

/** Command de estado: repetirlo sobre un pedido que ya está ahí no cambia nada. */
function orderStatusCommand(to: RestoOrderStatus, definition: OrderStatusEvent, onlyFrom?: RestoOrderStatus) {
    return async (
        tx: any,
        actor: RestoActor,
        context: CommandContext,
        location: RestoLocationRow,
        orderId: string,
        input: OrderVersionInput,
    ): Promise<CommandOutput<OrderDto>> => {
        requirePermission(actor, 'orders:write');
        const row = await loadOrderForUpdate(tx, location, orderId);
        await assertOrderVersion(tx, row, input.expectedVersion);
        if (row.status === to) return { value: await orderView(tx, row), events: [] };
        if (onlyFrom && row.status !== onlyFrom && !isFinalStatus(row.status as RestoOrderStatus)) {
            throw new DomainError('conflict', `El pedido #${row.number} ya cambió de estado. Revisa los datos actualizados.`);
        }
        const { event } = await transitionOrderRow(tx, context, location, row, to, definition);
        // Marcar el pedido completo manda sobre lo que llevaba cada estación.
        await tx.update(restoOrderItems).set({ prep: null }).where(eq(restoOrderItems.orderId, row.id));
        const closed = to === 'served' ? await closeSettledCounterOrders(tx, context, location, [row.id]) : [];
        const events = [event, ...closed];
        await writeOutbox(tx, events);
        const [current]: OrderRow[] = await tx.select().from(restoOrders).where(eq(restoOrders.id, row.id)).limit(1);
        return { value: await orderView(tx, current), events };
    };
}

/** Alguien del equipo (cocina o salón) toma el pedido nuevo. */
export const acceptOrderCommand = orderStatusCommand('preparing', orderAcceptedV1, 'received');
export const markOrderReadyCommand = orderStatusCommand('ready', orderReadyV1);
/** Corrige un "listo" marcado por error. */
export const recallOrderCommand = orderStatusCommand('preparing', orderRecalledV1, 'ready');
export const serveOrderCommand = orderStatusCommand('served', orderServedV1);

/** Marcha un tiempo que esperaba. Sin pantalla de cocina, queda en preparación de inmediato. */
export async function fireOrderCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, orderId: string): Promise<CommandOutput<OrderDto>> {
    requirePermission(actor, 'orders:write');
    const row = await loadOrderForUpdate(tx, location, orderId);
    if (isFinalStatus(row.status as RestoOrderStatus)) throw finalStateError(row);
    if (!row.held) return { value: await orderView(tx, row), events: [] };
    const settings = parseLocationSettings(location.settings);
    const now = context.now ?? new Date();
    const onScreen = settings.capabilities.hasKitchen && isRestoFeatureEnabled(settings, 'kitchen');
    const [fired]: OrderRow[] = await tx.update(restoOrders).set({ held: false, firedAt: now, version: row.version + 1, updatedAt: now }).where(eq(restoOrders.id, row.id)).returning();
    const events: DomainEventEnvelope[] = [buildEvent(orderFiredV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { version: fired.version, course: row.course } })];
    let current = fired;
    if (!onScreen) {
        const { updated, event } = await transitionOrderRow(tx, context, location, fired, 'preparing', orderAcceptedV1);
        current = updated;
        events.push(event);
    }
    await writeOutbox(tx, events);
    return { value: await orderView(tx, current), events };
}

/**
 * Avance de una estación. No pide versión: dos puestos marcan a la vez partes distintas
 * del mismo pedido y ninguno debe rechazar al otro; el bloqueo de la fila los ordena.
 */
export async function updatePrepCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, orderId: string, input: PrepInput): Promise<CommandOutput<OrderDto>> {
    requirePermission(actor, 'orders:write');
    const row = await loadOrderForUpdate(tx, location, orderId);
    if (isFinalStatus(row.status as RestoOrderStatus)) throw finalStateError(row);
    if (row.status === 'served') throw new DomainError('conflict', `El pedido #${row.number} ya se entregó.`);
    if (row.held) throw new DomainError('conflict', `El pedido #${row.number} espera a que lo marchen.`);
    const items = (await loadOrderItems(tx, [row.id])).get(row.id) ?? [];
    const next = applyPrep(row.status as RestoOrderStatus, items, input);
    if (!next.touched) return { value: await orderView(tx, row), events: [] };
    for (const item of items) await tx.update(restoOrderItems).set({ prep: next.prep.get(item.id) }).where(eq(restoOrderItems.id, item.id));

    const events: DomainEventEnvelope[] = [];
    let current: typeof row;
    if (next.status !== row.status && next.status !== 'received') {
        const definition = next.status === 'ready' ? orderReadyV1 : row.status === 'ready' ? orderRecalledV1 : orderAcceptedV1;
        const { updated, event } = await transitionOrderRow(tx, context, location, row, next.status, definition);
        current = updated;
        events.push(event);
    } else {
        [current] = await tx.update(restoOrders).set({ version: row.version + 1, updatedAt: context.now ?? new Date() }).where(eq(restoOrders.id, row.id)).returning();
        events.push(buildEvent(orderProgressedV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { version: current.version, station: input.station, step: input.step } }));
    }
    await writeOutbox(tx, events);
    return { value: await orderView(tx, current), events };
}

export async function closeOrderCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    orderId: string,
    input: CloseOrderInput,
): Promise<CommandOutput<OrderDto>> {
    requirePermission(actor, 'orders:write');
    const row = await loadOrderForUpdate(tx, location, orderId);
    await assertOrderVersion(tx, row, input.expectedVersion);
    if (row.status === 'closed') return { value: await orderView(tx, row), events: [] };
    if (isFinalStatus(row.status as RestoOrderStatus)) throw finalStateError(row);
    assertCanClose(actor, location, [row], input.allowUnpaid);
    const { updated, event } = await transitionOrderRow(tx, context, location, row, 'closed', orderClosedV1);
    const events = [event, ...await cancelPendingLinks(tx, { ...context, locationId: location.id }, [row.id])];
    await writeOutbox(tx, events);
    return { value: await orderView(tx, updated), events };
}

/** Libera la mesa: cierra todos sus pedidos abiertos en una transacción. */
export async function closeTableCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    tableId: string,
    input: CloseTableInput,
): Promise<CommandOutput<TableDto>> {
    requirePermission(actor, 'orders:write');
    const table = await loadTableForUpdate(tx, location, tableId);
    const rows: OrderRow[] = await tx.select().from(restoOrders)
        .where(and(eq(restoOrders.tableId, table.id), inArray(restoOrders.status, [...OPEN_ORDER_STATUSES])))
        .orderBy(asc(restoOrders.id))
        .for('update');
    assertCanClose(actor, location, rows, input.allowUnpaid);
    const events: DomainEventEnvelope[] = [];
    for (const row of rows) {
        const { event } = await transitionOrderRow(tx, context, location, row, 'closed', orderClosedV1);
        events.push(event);
    }
    events.push(...await cancelPendingLinks(tx, { ...context, locationId: location.id }, rows.map((row) => row.id)));
    if (events.length > 0) await writeOutbox(tx, events);
    return { value: await tableView(tx, location, table.id), events };
}

/**
 * Pasa todo lo abierto de una mesa a otra. Si la otra ya tiene pedidos, quedan
 * unidas en una sola cuenta.
 */
export async function moveTableOrdersCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    tableId: string,
    input: MoveTableInput,
): Promise<CommandOutput<TableDto>> {
    requirePermission(actor, 'orders:write');
    if (tableId === input.targetTableId) throw new DomainError('validation', 'Elige otra mesa.', { fieldErrors: { targetTableId: 'Elige otra mesa.' } });
    // Siempre en el mismo orden, para que dos cambios cruzados no se traben.
    for (const id of [tableId, input.targetTableId].sort()) await loadTableForUpdate(tx, location, id);
    const [target]: TableRow[] = await tx.select().from(restoTables).where(eq(restoTables.id, input.targetTableId)).limit(1);
    const rows: OrderRow[] = await tx.select().from(restoOrders)
        .where(and(eq(restoOrders.tableId, tableId), inArray(restoOrders.status, [...OPEN_ORDER_STATUSES])))
        .orderBy(asc(restoOrders.id))
        .for('update');
    if (rows.length === 0) throw new DomainError('conflict', 'Esta mesa no tiene pedidos abiertos.');
    const now = context.now ?? new Date();
    const events: DomainEventEnvelope[] = [];
    for (const row of rows) {
        await tx.update(restoOrders)
            .set({ tableId: target.id, tableName: target.name, version: row.version + 1, updatedAt: now })
            .where(eq(restoOrders.id, row.id));
        events.push(buildEvent(orderMovedV1, { ...context, locationId: location.id }, {
            aggregateId: row.id,
            payload: { version: row.version + 1, fromTableId: tableId, toTableId: target.id },
        }));
    }
    await writeOutbox(tx, events);
    return { value: await tableView(tx, location, target.id), events };
}

/** Descuento o cortesía sobre una cuenta: reemplaza el que hubiera y recalcula el impuesto. */
export async function discountOrdersCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: DiscountOrdersInput,
): Promise<CommandOutput<OrderDto[]>> {
    requirePermission(actor, 'discounts:apply');
    const rows: OrderRow[] = await tx.select().from(restoOrders)
        .where(and(inArray(restoOrders.id, input.orderIds), eq(restoOrders.locationId, location.id)))
        .orderBy(asc(restoOrders.id))
        .for('update');
    if (rows.length !== input.orderIds.length) throw new DomainError('not_found', 'No encontramos alguno de los pedidos.');
    for (const row of rows) {
        if (isFinalStatus(row.status as RestoOrderStatus)) throw finalStateError(row);
        if (row.paidMinor > 0) {
            throw new DomainError('conflict', `El pedido #${row.number} ya tiene un cobro. Anúlalo en Caja para cambiar el descuento.`, { reason: 'paid' });
        }
    }
    const subtotals = rows.map((row) => row.subtotalMinor);
    const accountSubtotal = subtotals.reduce((sum, value) => sum + value, 0);
    if (input.kind === 'amount' && input.value > accountSubtotal) {
        const message = 'El descuento supera el valor de los productos.';
        throw new DomainError('validation', message, { fieldErrors: { value: message } });
    }
    const discountMinor = input.kind === 'none' ? 0 : input.kind === 'amount' ? input.value : Math.round((accountSubtotal * input.value) / 100);
    const shares = spreadDiscount(subtotals, discountMinor);
    const { taxRateBasisPoints } = parseLocationSettings(location.settings);
    const now = context.now ?? new Date();
    const events: DomainEventEnvelope[] = [];
    const updated: OrderRow[] = [];
    for (const [index, row] of rows.entries()) {
        await releaseBenefits(tx, row, now);
        const totals = computeTotals(row.subtotalMinor - shares[index], taxRateBasisPoints, row.pricesIncludeTax);
        const totalMinor = totals.totalMinor + row.deliveryFeeMinor;
        const reason = shares[index] > 0 ? input.reason : null;
        const [saved]: OrderRow[] = await tx.update(restoOrders).set({
            discountMinor: shares[index],
            discountReason: reason,
            discountedByUserId: shares[index] > 0 ? actor.userId : null,
            taxMinor: totals.taxMinor,
            totalMinor,
            version: row.version + 1,
            updatedAt: now,
        }).where(eq(restoOrders.id, row.id)).returning();
        updated.push(saved);
        events.push(buildEvent(orderDiscountedV1, { ...context, locationId: location.id }, {
            aggregateId: row.id,
            payload: { version: saved.version, discountMinor: shares[index], totalMinor, currency: row.currency, reason, approvedBy: actor.approvedBy },
        }));
    }
    // Un enlace por el monto anterior ya no debe poder pagarse.
    events.push(...await cancelPendingLinks(tx, { ...context, locationId: location.id }, input.orderIds));
    events.push(...await closeSettledCounterOrders(tx, context, location, input.orderIds));
    await writeOutbox(tx, events);
    return { value: await Promise.all(updated.map((row) => orderView(tx, row))), events };
}

export async function cancelOrderCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    orderId: string,
    input: CancelOrderInput,
): Promise<CommandOutput<OrderDto>> {
    requirePermission(actor, 'orders:cancel');
    const row = await loadOrderForUpdate(tx, location, orderId);
    await assertOrderVersion(tx, row, input.expectedVersion);
    if (row.status === 'cancelled') return { value: await orderView(tx, row), events: [] };
    if (row.status === 'closed') throw finalStateError(row);
    const byApp = row.source === 'uber_eats' || row.source === 'rappi';
    if (row.paidMinor > 0 && !byApp) {
        throw new DomainError('conflict', `El pedido #${row.number} ya tiene un cobro. Anula primero el cobro en Caja.`, { reason: 'paid' });
    }
    const dispatch = row.channel === 'delivery' ? await lockDispatchOf(tx, row.id) : null;
    if (dispatch && ACTIVE_DELIVERY_STATUSES.includes(dispatch.status as RestoDeliveryStatus)) {
        throw new DomainError('conflict', `El pedido #${row.number} tiene un repartidor en curso. Cancela primero el reparto.`, { reason: 'delivery_active' });
    }

    const { updated, events } = await cancelOrderRow(tx, context, location, row, input.reason ?? null, actor.approvedBy);
    await writeOutbox(tx, events);
    return { value: await orderView(tx, updated), events };
}

/** Anula un pedido ya bloqueado y suelta lo que tenía tomado. Quien llama guarda los eventos. */
export async function cancelOrderRow(tx: any, context: CommandContext, location: RestoLocationRow, row: OrderRow, reason: string | null, approvedBy?: string): Promise<{ updated: OrderRow; events: DomainEventEnvelope[] }> {
    const now = context.now ?? new Date();
    await releaseBenefits(tx, row, now);
    // Lo que cobró la app de delivery se devuelve allá; aquí deja de contar como venta.
    const released = row.paidMinor > 0 ? await releasePlatformPayments(tx, { ...context, locationId: location.id }, row.id, reason, now) : [];
    const [updated] = await tx.update(restoOrders)
        .set({ status: 'cancelled', cancelledAt: now, cancelReason: reason, version: row.version + 1, updatedAt: now })
        .where(eq(restoOrders.id, row.id))
        .returning();
    const event = buildEvent(orderCancelledV1, { ...context, locationId: location.id }, {
        aggregateId: row.id,
        payload: { version: updated.version, from: row.status as RestoOrderStatus, reason, approvedBy },
    });
    const items = row.status === 'received' ? (await loadOrderItems(tx, [row.id])).get(row.id) ?? [] : [];
    return { updated, events: [event, ...released, ...await returnPortions(tx, context, location.id, items), ...await cancelPendingLinks(tx, { ...context, locationId: location.id }, [row.id])] };
}

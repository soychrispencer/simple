import { and, asc, eq, getTableColumns, inArray, is, isNull, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { accountUsers, accounts, platformOutbox } from '../../../db/schema.js';
import * as restoSchema from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { localDate } from '../reports/service.js';
import type { RestoSubscriptionRecord } from '../billing/service.js';
import { listLocations, loadLocationForActor, RESTO_VERTICAL, requirePermission, toLocationDto, type RestoActor, type RestoLocationDto, type RestoLocationRow } from './service.js';

const { restoLocations, restoOrders, restoPayments, restoShifts } = restoSchema;

/** Cierra un local que ya no opera. Su historia queda; deja de aparecer y de recibir pedidos. */
export async function archiveLocationCommand(tx: any, actor: RestoActor, locationId: string): Promise<{ value: RestoLocationDto; events: [] }> {
    requirePermission(actor, 'location:manage');
    // Se bloquean todos: dos cierres a la vez no pueden dejar el negocio sin locales.
    const all: RestoLocationRow[] = await tx.select().from(restoLocations)
        .where(and(eq(restoLocations.accountId, actor.businessId), eq(restoLocations.status, 'active'))).orderBy(asc(restoLocations.id)).for('update');
    const row = await loadLocationForActor(tx, actor, locationId);
    if (all.length <= 1) throw new DomainError('conflict', 'Es tu único local. Crea otro antes de cerrarlo.');
    const [open] = await tx.select({ id: restoOrders.id }).from(restoOrders)
        .where(and(eq(restoOrders.locationId, row.id), sql`${restoOrders.status} NOT IN ('closed', 'cancelled')`)).limit(1);
    if (open) throw new DomainError('conflict', 'Este local tiene pedidos abiertos. Ciérralos primero.');
    const [shift] = await tx.select({ id: restoShifts.id }).from(restoShifts).where(and(eq(restoShifts.locationId, row.id), eq(restoShifts.status, 'open'))).limit(1);
    if (shift) throw new DomainError('conflict', 'Este local tiene la caja abierta. Ciérrala primero.');
    const [updated] = await tx.update(restoLocations).set({ status: 'archived', version: row.version + 1, updatedAt: new Date() }).where(eq(restoLocations.id, row.id)).returning();
    return { value: toLocationDto(updated), events: [] };
}

export type BranchOverviewDto = {
    locations: Array<{
        id: string;
        name: string;
        currency: string;
        salesMinor: number;
        paymentCount: number;
        /** Mismo día de la semana pasada, hasta esta hora. */
        previousMinor: number;
        openOrders: number;
        /** Minutos del pedido sin tomar más antiguo; null si no hay. */
        waitingMinutes: number | null;
        tillOpen: boolean;
    }>;
};

/** Todos los locales de un vistazo. Cada uno corta el día en su propia zona horaria. */
export async function getBranchOverview(db: any, actor: RestoActor, now = new Date()): Promise<BranchOverviewDto> {
    requirePermission(actor, 'sales:read');
    const rows = await listLocations(db, actor);
    const nowIso = now.toISOString();
    return {
        locations: await Promise.all(rows.map(async (row) => {
            const start = sql`(${localDate(row.timezone, now)}::timestamp at time zone ${row.timezone})`;
            const week = sql`interval '7 days'`;
            const captured = and(eq(restoPayments.locationId, row.id), eq(restoPayments.status, 'captured'));
            const [[sales], [orders], [shift]] = await Promise.all([
                db.select({
                    today: sql<number>`coalesce(sum(${restoPayments.amountMinor}) filter (where ${restoPayments.capturedAt} >= ${start}), 0)::float8`,
                    count: sql<number>`(count(*) filter (where ${restoPayments.capturedAt} >= ${start}))::int`,
                    previous: sql<number>`coalesce(sum(${restoPayments.amountMinor}) filter (where ${restoPayments.capturedAt} < ${nowIso}::timestamptz - ${week}), 0)::float8`,
                }).from(restoPayments).where(and(captured, sql`(${restoPayments.capturedAt} >= ${start} OR (${restoPayments.capturedAt} >= ${start} - ${week} AND ${restoPayments.capturedAt} < ${nowIso}::timestamptz - ${week}))`)),
                db.select({
                    open: sql<number>`count(*)::int`,
                    waiting: sql<number | null>`(extract(epoch from (${nowIso}::timestamptz - min(${restoOrders.placedAt}) filter (where ${restoOrders.status} = 'received' and not ${restoOrders.held} and ${restoOrders.scheduledFor} is null))) / 60)::float8`,
                }).from(restoOrders).where(and(eq(restoOrders.locationId, row.id), sql`${restoOrders.status} NOT IN ('closed', 'cancelled')`)),
                db.select({ id: restoShifts.id }).from(restoShifts).where(and(eq(restoShifts.locationId, row.id), eq(restoShifts.status, 'open'))).limit(1),
            ]);
            return {
                id: row.id, name: row.name, currency: row.currency,
                salesMinor: sales.today, paymentCount: sales.count, previousMinor: sales.previous,
                openOrders: orders.open, waitingMinutes: orders.waiting === null ? null : Math.floor(orders.waiting), tillOpen: Boolean(shift),
            };
        })),
    };
}

/** Toda tabla de SimpleResto que guarda a qué negocio pertenece. Las nuevas entran solas. */
const OWNED_TABLES = Object.values(restoSchema)
    .filter((table): table is any => is(table, PgTable) && 'accountId' in getTableColumns(table as any));

/**
 * Pasa el restaurante de la cuenta personal a un espacio de empresa recién creado en el Core.
 * Un equipo no puede entrar a una cuenta personal: vería lo que su dueño tiene en otras apps.
 */
export async function moveBusinessCommand(tx: any, actor: RestoActor, fromAccountId: string, subscription: RestoSubscriptionRecord | null): Promise<{ value: { moved: number }; events: [] }> {
    if (actor.accountRole !== 'owner' || actor.isPersonalBusiness) throw new DomainError('forbidden', 'Entra al espacio de empresa que creaste para traer tus locales.');
    const [source] = await tx.select({ role: accountUsers.role, isPersonal: accounts.isPersonal }).from(accountUsers)
        .innerJoin(accounts, eq(accounts.id, accountUsers.accountId))
        .where(and(eq(accountUsers.accountId, fromAccountId), eq(accountUsers.userId, actor.userId))).limit(1);
    if (!source || source.role !== 'owner' || !source.isPersonal) throw new DomainError('not_found', 'No encontramos tu cuenta personal.');
    if (subscription?.status === 'active') throw new DomainError('conflict', 'Tu plan está contratado en la cuenta personal. Escríbenos para trasladarlo junto con tus locales.', { reason: 'active_plan' });
    // En orden, para no cruzarse con otro traslado.
    await tx.select({ id: accounts.id }).from(accounts).where(inArray(accounts.id, [fromAccountId, actor.businessId])).orderBy(asc(accounts.id)).for('update');
    const [occupied] = await tx.select({ id: restoLocations.id }).from(restoLocations).where(eq(restoLocations.accountId, actor.businessId)).limit(1);
    if (occupied) throw new DomainError('conflict', 'Este espacio ya tiene locales.');
    const locations = await tx.select({ id: restoLocations.id }).from(restoLocations).where(eq(restoLocations.accountId, fromAccountId)).orderBy(asc(restoLocations.id)).for('update');
    for (const table of OWNED_TABLES) await tx.update(table).set({ accountId: actor.businessId }).where(eq(table.accountId, fromAccountId));
    // Lo que aún no se procesa debe encontrar al negocio en su cuenta nueva.
    await tx.update(platformOutbox).set({ businessId: actor.businessId })
        .where(and(eq(platformOutbox.businessId, fromAccountId), eq(platformOutbox.vertical, RESTO_VERTICAL), isNull(platformOutbox.publishedAt)));
    return { value: { moved: locations.length }, events: [] };
}


import { and, asc, desc, eq, ilike, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { restoCoupons, restoCustomers, restoLoyaltyEntries, restoOrderItems, restoOrders, restoReservations, type RestoReservationStatus } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { normalizePhone } from '../delivery/phone.js';
import { computeTotals } from '../ordering/pricing.js';
import { orderView, loadOrderForUpdate, type OrderDto } from '../ordering/service.js';
import { orderDiscountedV1 } from '../ordering/events.js';
import { cancelPendingLinks } from '../settlement/ledger.js';
import { parseLocationSettings } from '../shared/flags.js';
import { deleteChatsByPhone } from '../messaging/inbox.js';
import { loadLocationForActor, requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { addPoints, couponReason, customersEnabled, redeemCoupon, resolveCoupon } from './benefits.js';
import { couponCreatedV1, couponToggledV1, customerDeletedV1, customerSavedV1, orderCustomerSetV1, pointsAdjustedV1 } from './events.js';
import type { CreateCouponInput, JoinInput, SaveCustomerInput, UpdateCustomerInput } from './schemas.js';

type CustomerRow = typeof restoCustomers.$inferSelect;
type CouponRow = typeof restoCoupons.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;
type Output<T> = { value: T; events: DomainEventEnvelope[] };

export async function loadCustomersLocation(dbOrTx: any, actor: RestoActor, locationId: string, options: { forUpdate?: boolean } = {}): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId, options);
    if (!customersEnabled(location)) throw new DomainError('feature_disabled', 'Clientes aún no está disponible para este local.');
    return location;
}

export type CustomerDto = {
    id: string; name: string; phone: string; email: string | null; notes: string | null; points: number; marketing: boolean; since: string;
    orders: number; spentMinor: number; lastOrderAt: string | null;
};

const stats = {
    orders: sql<number>`count(${restoOrders.id}) filter (where ${restoOrders.status} <> 'cancelled')::int`,
    spentMinor: sql<number>`coalesce(sum(${restoOrders.paidMinor}) filter (where ${restoOrders.status} <> 'cancelled'), 0)::float8`,
    lastOrderAt: sql<Date | string | null>`max(${restoOrders.placedAt}) filter (where ${restoOrders.status} <> 'cancelled')`,
};

const toDto = (row: CustomerRow, data: { orders: number; spentMinor: number; lastOrderAt: Date | string | null } = { orders: 0, spentMinor: 0, lastOrderAt: null }): CustomerDto => ({
    id: row.id, name: row.name, phone: row.phone, email: row.email, notes: row.notes, points: row.points, marketing: row.marketingAt !== null, since: row.createdAt.toISOString(),
    orders: data.orders, spentMinor: data.spentMinor, lastOrderAt: data.lastOrderAt ? new Date(data.lastOrderAt).toISOString() : null,
});

/** Un `%` escrito en el buscador es un carácter, no un comodín. */
const likeText = (value: string) => `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

export async function listCustomers(db: any, actor: RestoActor, input: { q: string; sort: 'recent' | 'spent' | 'visits' }): Promise<{ total: number; items: CustomerDto[] }> {
    // El equipo busca a quien tiene al frente; la base completa es de quien administra.
    requirePermission(actor, input.q.length >= 3 ? 'customers:write' : 'customers:manage');
    const digits = input.q.replace(/\D/g, '');
    const where = and(eq(restoCustomers.accountId, actor.businessId), input.q
        ? or(ilike(restoCustomers.name, likeText(input.q)), ...(digits.length >= 4 ? [ilike(restoCustomers.phone, `%${digits}%`)] : [])) : undefined);
    const order = input.sort === 'spent' ? desc(stats.spentMinor) : input.sort === 'visits' ? desc(stats.orders) : sql`${stats.lastOrderAt} desc nulls last`;
    const rows: Array<{ customer: CustomerRow; orders: number; spentMinor: number; lastOrderAt: Date | null }> = await db.select({ customer: restoCustomers, ...stats }).from(restoCustomers)
        .leftJoin(restoOrders, eq(restoOrders.customerId, restoCustomers.id)).where(where).groupBy(restoCustomers.id)
        .orderBy(order, asc(restoCustomers.name)).limit(input.q && actor.role !== 'owner' ? 10 : 200);
    const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(restoCustomers).where(where);
    return { total, items: rows.map(({ customer, ...data }) => toDto(customer, data)) };
}

export type CustomerDetailDto = CustomerDto & {
    favorites: Array<{ name: string; quantity: number }>;
    recentOrders: Array<{ id: string; number: number; channel: string; status: string; totalMinor: number; placedAt: string }>;
    points: number;
    entries: Array<{ id: string; kind: 'earn' | 'redeem' | 'adjust'; points: number; reason: string | null; orderNumber: number | null; createdAt: string }>;
    reservations: Array<{ id: string; status: RestoReservationStatus; partySize: number; startsAt: string }>;
    noShows: number;
};

async function loadCustomer(dbOrTx: any, actor: RestoActor, id: string, forUpdate = false): Promise<CustomerRow> {
    let query = dbOrTx.select().from(restoCustomers).where(and(eq(restoCustomers.id, id), eq(restoCustomers.accountId, actor.businessId))).limit(1);
    if (forUpdate) query = query.for('update');
    const [row] = await query;
    if (!row) throw new DomainError('not_found', 'No encontramos a ese cliente.');
    return row;
}

export async function getCustomer(db: any, actor: RestoActor, id: string): Promise<CustomerDetailDto> {
    requirePermission(actor, 'customers:write');
    const row = await loadCustomer(db, actor, id);
    const own = eq(restoOrders.customerId, id);
    const [[data], favorites, orders, entries, reservations, [missed]] = await Promise.all([
        db.select(stats).from(restoOrders).where(own),
        db.select({ name: sql<string>`max(${restoOrderItems.name})`, quantity: sql<number>`sum(${restoOrderItems.quantity})::int` }).from(restoOrderItems)
            .innerJoin(restoOrders, eq(restoOrders.id, restoOrderItems.orderId)).where(and(own, ne(restoOrders.status, 'cancelled')))
            .groupBy(sql`coalesce(${restoOrderItems.productId}::text, ${restoOrderItems.name})`).orderBy(desc(sql`sum(${restoOrderItems.quantity})`)).limit(3),
        db.select().from(restoOrders).where(own).orderBy(desc(restoOrders.placedAt)).limit(10),
        db.select({ entry: restoLoyaltyEntries, orderNumber: restoOrders.number }).from(restoLoyaltyEntries)
            .leftJoin(restoOrders, eq(restoOrders.id, restoLoyaltyEntries.orderId)).where(eq(restoLoyaltyEntries.customerId, id)).orderBy(desc(restoLoyaltyEntries.createdAt)).limit(20),
        db.select().from(restoReservations).where(eq(restoReservations.customerId, id)).orderBy(desc(restoReservations.startsAt)).limit(5),
        db.select({ count: sql<number>`count(*)::int` }).from(restoReservations).where(and(eq(restoReservations.customerId, id), eq(restoReservations.status, 'no_show'))),
    ]);
    return {
        ...toDto(row, data), favorites, noShows: missed.count,
        recentOrders: orders.map((order: OrderRow) => ({ id: order.id, number: order.number, channel: order.channel, status: order.status, totalMinor: order.totalMinor, placedAt: order.placedAt.toISOString() })),
        entries: entries.map(({ entry, orderNumber }: { entry: typeof restoLoyaltyEntries.$inferSelect; orderNumber: number | null }) => ({ id: entry.id, kind: entry.kind, points: entry.points, reason: entry.reason, orderNumber, createdAt: entry.createdAt.toISOString() })),
        reservations: reservations.map((item: typeof restoReservations.$inferSelect) => ({ id: item.id, status: item.status, partySize: item.partySize, startsAt: item.startsAt.toISOString() })),
    };
}

function requirePhone(raw: string, location: RestoLocationRow): string {
    const phone = normalizePhone(raw, location.countryCode);
    if (!phone) throw new DomainError('validation', 'Revisa el teléfono.', { fieldErrors: { phone: 'Revisa el número.' } });
    return phone;
}

const isUniqueViolation = (error: unknown) => {
    const candidate = error as { code?: string; cause?: { code?: string } };
    return candidate?.code === '23505' || candidate?.cause?.code === '23505';
};

/** Crea la ficha si el teléfono es nuevo. Si ya existe la devuelve sin cambiar nada: quien la escribe puede no ser su dueño. */
export async function ensureCustomer(tx: any, context: CommandContext, location: RestoLocationRow, input: { name: string; phone: string; email?: string | null; notes?: string | null; marketing: boolean }, source: CustomerRow['consentSource'], now: Date): Promise<{ row: CustomerRow; created: boolean; events: DomainEventEnvelope[] }> {
    const phone = requirePhone(input.phone, location);
    const [created]: CustomerRow[] = await tx.insert(restoCustomers).values({
        accountId: location.accountId, name: input.name, phone, email: input.email ?? null, notes: input.notes ?? null,
        consentAt: now, consentSource: source, marketingAt: input.marketing ? now : null, createdAt: now, updatedAt: now,
    }).onConflictDoNothing().returning();
    if (created) return { row: created, created: true, events: [buildEvent(customerSavedV1, { ...context, locationId: location.id }, { aggregateId: created.id, payload: { created: true, source } })] };
    const [row]: CustomerRow[] = await tx.select().from(restoCustomers).where(and(eq(restoCustomers.accountId, location.accountId), eq(restoCustomers.phone, phone))).limit(1);
    return { row, created: false, events: [] };
}

export async function createCustomerCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: SaveCustomerInput): Promise<Output<CustomerDto>> {
    requirePermission(actor, 'customers:write');
    const { row, created, events } = await ensureCustomer(tx, context, location, input, 'staff', context.now ?? new Date());
    if (!created) throw new DomainError('conflict', `Ese teléfono ya es de ${row.name}.`, { reason: 'exists', customerId: row.id, fieldErrors: { phone: `Ya es de ${row.name}.` } });
    await writeOutbox(tx, events);
    return { value: toDto(row), events };
}

export async function updateCustomerCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: UpdateCustomerInput): Promise<Output<CustomerDto>> {
    requirePermission(actor, 'customers:manage');
    const row = await loadCustomer(tx, actor, id, true);
    const now = context.now ?? new Date();
    let updated: CustomerRow;
    try {
        [updated] = await tx.update(restoCustomers).set({
            name: input.name, phone: requirePhone(input.phone, location), email: input.email, notes: input.notes,
            marketingAt: input.marketing ? row.marketingAt ?? now : null, updatedAt: now,
        }).where(eq(restoCustomers.id, id)).returning();
    } catch (error) {
        if (isUniqueViolation(error)) throw new DomainError('conflict', 'Otro cliente ya tiene ese teléfono.', { fieldErrors: { phone: 'Otro cliente ya tiene ese teléfono.' } });
        throw error;
    }
    const events = [buildEvent(customerSavedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { created: false, source: 'staff' } })];
    await writeOutbox(tx, events);
    return { value: toDto(updated), events };
}

/** Derecho a ser olvidado: borra la ficha y sus datos en pedidos y reservas. Las ventas quedan, sin nombre. */
export async function deleteCustomerCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string): Promise<Output<{ id: string }>> {
    requirePermission(actor, 'customers:manage');
    const row = await loadCustomer(tx, actor, id, true);
    const [open] = await tx.select({ id: restoOrders.id }).from(restoOrders)
        .where(and(eq(restoOrders.customerId, id), inArray(restoOrders.status, ['received', 'preparing', 'ready', 'served']))).limit(1);
    if (open) throw new DomainError('conflict', 'Este cliente tiene un pedido abierto. Ciérralo antes de borrar sus datos.');
    if (row.creditBalanceMinor !== 0) throw new DomainError('conflict', 'Este cliente tiene saldo pendiente en su cuenta. Regístralo como pagado antes de borrar sus datos.');
    await tx.update(restoOrders).set({ customerName: null, customerPhone: null }).where(and(eq(restoOrders.accountId, actor.businessId), or(eq(restoOrders.customerId, id), eq(restoOrders.customerPhone, row.phone))));
    await tx.delete(restoReservations).where(and(eq(restoReservations.accountId, actor.businessId), or(eq(restoReservations.customerId, id), eq(restoReservations.phone, row.phone))));
    await deleteChatsByPhone(tx, actor.businessId, row.phone);
    await tx.delete(restoCustomers).where(eq(restoCustomers.id, id));
    const events = [buildEvent(customerDeletedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: {} })];
    await writeOutbox(tx, events);
    return { value: { id }, events };
}

export async function adjustPointsCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, input: { points: number; reason: string }): Promise<Output<CustomerDto>> {
    requirePermission(actor, 'customers:manage');
    const row = await loadCustomer(tx, actor, id);
    const balance = await addPoints(tx, { customerId: id, locationId: location.id, orderId: null, kind: 'adjust', ...input, userId: actor.userId, now: context.now ?? new Date() });
    const events = [buildEvent(pointsAdjustedV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { ...input, balance } })];
    await writeOutbox(tx, events);
    return { value: toDto({ ...row, points: balance }), events };
}

// ── Cliente, premio y cupón en un pedido ─────────────────────────────────────

async function setOrderCustomer(tx: any, context: CommandContext, order: OrderRow, customerId: string | null): Promise<DomainEventEnvelope> {
    const [spent] = await tx.select({ total: sql<number>`coalesce(sum(${restoLoyaltyEntries.points}), 0)::int` }).from(restoLoyaltyEntries)
        .where(and(eq(restoLoyaltyEntries.orderId, order.id), eq(restoLoyaltyEntries.kind, 'redeem')));
    if (spent.total < 0) throw new DomainError('conflict', 'Este pedido ya usó un premio. Quita el descuento antes de cambiar el cliente.');
    await tx.update(restoOrders).set({ customerId, version: order.version + 1, updatedAt: context.now ?? new Date() }).where(eq(restoOrders.id, order.id));
    return buildEvent(orderCustomerSetV1, { ...context, locationId: order.locationId }, { aggregateId: order.id, payload: { customerId } });
}

const freshOrder = async (tx: any, id: string): Promise<OrderDto> => {
    const [row]: OrderRow[] = await tx.select().from(restoOrders).where(eq(restoOrders.id, id)).limit(1);
    return orderView(tx, row);
};

export async function setOrderCustomerCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, orderId: string, customerId: string | null): Promise<Output<OrderDto>> {
    requirePermission(actor, 'customers:write');
    const order = await loadOrderForUpdate(tx, location, orderId);
    if (order.status === 'cancelled') throw new DomainError('conflict', 'El pedido está anulado.');
    if (customerId) await loadCustomer(tx, actor, customerId);
    if (order.customerId === customerId) return { value: await freshOrder(tx, orderId), events: [] };
    const events = [await setOrderCustomer(tx, context, order, customerId)];
    await writeOutbox(tx, events);
    return { value: await freshOrder(tx, orderId), events };
}

/** Descuento que da el programa o un cupón: lo decide una regla del dueño, así que lo aplica cualquiera del equipo. */
async function applyBenefit(tx: any, context: CommandContext, location: RestoLocationRow, order: OrderRow, amountMinor: number, reason: string, userId: string): Promise<DomainEventEnvelope[]> {
    const { taxRateBasisPoints } = parseLocationSettings(location.settings);
    const totals = computeTotals(order.subtotalMinor - amountMinor, taxRateBasisPoints, order.pricesIncludeTax);
    const totalMinor = totals.totalMinor + order.deliveryFeeMinor;
    await tx.update(restoOrders).set({ discountMinor: amountMinor, discountReason: reason, discountedByUserId: userId, taxMinor: totals.taxMinor, totalMinor, version: order.version + 1, updatedAt: context.now ?? new Date() }).where(eq(restoOrders.id, order.id));
    return [
        buildEvent(orderDiscountedV1, { ...context, locationId: location.id }, { aggregateId: order.id, payload: { version: order.version + 1, discountMinor: amountMinor, totalMinor, currency: order.currency, reason } }),
        ...await cancelPendingLinks(tx, { ...context, locationId: location.id }, [order.id]),
    ];
}

function assertCanBenefit(order: OrderRow): void {
    if (order.status === 'cancelled' || order.status === 'closed') throw new DomainError('conflict', 'El pedido ya está cerrado.');
    if (order.paidMinor > 0) throw new DomainError('conflict', 'El pedido ya tiene un cobro.', { reason: 'paid' });
    if (order.discountMinor > 0) throw new DomainError('conflict', 'El pedido ya tiene un descuento. Quítalo para usar otro.', { reason: 'discounted' });
}

export async function redeemRewardCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, orderId: string): Promise<Output<OrderDto>> {
    requirePermission(actor, 'customers:write');
    const { loyalty } = parseLocationSettings(location.settings);
    if (!loyalty.enabled) throw new DomainError('precondition_failed', 'El programa de fidelidad está apagado.');
    const order = await loadOrderForUpdate(tx, location, orderId);
    assertCanBenefit(order);
    if (!order.customerId) throw new DomainError('precondition_failed', 'Primero indica de quién es el pedido.');
    await addPoints(tx, { customerId: order.customerId, locationId: location.id, orderId, kind: 'redeem', points: -loyalty.goal, reason: 'Premio usado', userId: actor.userId, now: context.now ?? new Date() });
    const events = await applyBenefit(tx, context, location, order, Math.min(loyalty.rewardMinor, order.subtotalMinor), 'Premio de fidelidad', actor.userId);
    await writeOutbox(tx, events);
    return { value: await freshOrder(tx, orderId), events };
}

export async function applyCouponCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, orderId: string, code: string): Promise<Output<OrderDto>> {
    requirePermission(actor, 'orders:write');
    const order = await loadOrderForUpdate(tx, location, orderId);
    assertCanBenefit(order);
    const now = context.now ?? new Date();
    const applied = await resolveCoupon(tx, location, code, order.subtotalMinor, now, { forUpdate: true });
    await redeemCoupon(tx, applied, orderId, now);
    const events = await applyBenefit(tx, context, location, order, applied.amountMinor, couponReason(applied.coupon.code), actor.userId);
    await writeOutbox(tx, events);
    return { value: await freshOrder(tx, orderId), events };
}

/** El cliente se suma al programa desde el seguimiento de su pedido. No revela si el teléfono ya existía. */
export async function joinFromOrder(tx: any, context: CommandContext, location: RestoLocationRow, order: OrderRow, input: JoinInput): Promise<DomainEventEnvelope[]> {
    if (!customersEnabled(location) || !parseLocationSettings(location.settings).loyalty.enabled) throw new DomainError('not_found', 'Este local no tiene programa de fidelidad.');
    if (order.status === 'cancelled') throw new DomainError('conflict', 'El pedido está anulado.');
    if (order.customerId) throw new DomainError('conflict', 'Este pedido ya suma para alguien de la mesa.');
    const { row, events } = await ensureCustomer(tx, context, location, input, 'guest', context.now ?? new Date());
    const all = [...events, await setOrderCustomer(tx, context, order, row.id)];
    await writeOutbox(tx, all);
    return all;
}

// ── Cupones ──────────────────────────────────────────────────────────────────

export type CouponDto = Omit<CouponRow, 'accountId' | 'locationId' | 'createdAt'> & { discountedMinor: number };
const couponDto = ({ accountId: _account, locationId: _location, createdAt: _created, ...row }: CouponRow, discountedMinor: number): CouponDto => ({ ...row, discountedMinor });

export async function listCoupons(db: any, actor: RestoActor, location: RestoLocationRow): Promise<CouponDto[]> {
    requirePermission(actor, 'customers:manage');
    const rows: Array<{ coupon: CouponRow; discounted: number }> = await db.select({
        coupon: restoCoupons,
        discounted: sql<number>`(select coalesce(sum(r.amount_minor), 0) from resto_coupon_redemptions r where r.coupon_id = ${restoCoupons.id})::float8`,
    }).from(restoCoupons).where(eq(restoCoupons.locationId, location.id)).orderBy(desc(restoCoupons.active), desc(restoCoupons.createdAt));
    return rows.map((row) => couponDto(row.coupon, row.discounted));
}

export async function createCouponCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, input: CreateCouponInput): Promise<Output<CouponDto>> {
    requirePermission(actor, 'customers:manage');
    const [row]: CouponRow[] = await tx.insert(restoCoupons).values({ ...input, accountId: actor.businessId, locationId: location.id }).onConflictDoNothing().returning();
    if (!row) throw new DomainError('conflict', 'Ya tienes un cupón con ese código.', { fieldErrors: { code: 'Ya existe.' } });
    const events = [buildEvent(couponCreatedV1, { ...context, locationId: location.id }, { aggregateId: row.id, payload: { code: row.code, kind: row.kind, value: row.value } })];
    await writeOutbox(tx, events);
    return { value: couponDto(row, 0), events };
}

export async function toggleCouponCommand(tx: any, actor: RestoActor, context: CommandContext, location: RestoLocationRow, id: string, active: boolean): Promise<Output<{ id: string; active: boolean }>> {
    requirePermission(actor, 'customers:manage');
    const [row] = await tx.update(restoCoupons).set({ active }).where(and(eq(restoCoupons.id, id), eq(restoCoupons.locationId, location.id))).returning();
    if (!row) throw new DomainError('not_found', 'No encontramos ese cupón.');
    const events = [buildEvent(couponToggledV1, { ...context, locationId: location.id }, { aggregateId: id, payload: { active } })];
    await writeOutbox(tx, events);
    return { value: { id, active }, events };
}

/** Quienes aceptaron promociones, para usarlos fuera (una planilla). */
export async function exportMarketing(db: any, actor: RestoActor): Promise<string> {
    requirePermission(actor, 'customers:manage');
    const rows: CustomerRow[] = await db.select().from(restoCustomers).where(and(eq(restoCustomers.accountId, actor.businessId), isNotNull(restoCustomers.marketingAt))).orderBy(asc(restoCustomers.name));
    // Una celda que empieza con estos signos se ejecutaría como fórmula al abrirla.
    const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) && !/^\+\d+$/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
    return `\uFEFF${[['Nombre', 'Teléfono', 'Correo', 'Aceptó promociones'], ...rows.map((row) => [row.name, row.phone, row.email ?? '', row.marketingAt!.toISOString().slice(0, 10)])].map((line) => line.map(cell).join(',')).join('\r\n')}`;
}

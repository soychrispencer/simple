import { and, asc, eq, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import {
    restoCategories, restoChannelAccounts, restoChannelOrders, restoLocations, restoOrderItems, restoOrders, restoPaymentOrders, restoPayments, restoProducts, restoShifts,
    type RestoChannelProvider, type RestoChannelState,
} from '../../../db/schema/resto.js';
import { DeliveryAppError, type ExternalItem, type ExternalOrder } from '../../delivery-apps/types.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox, type OutboxHandler } from '../../platform/domain/outbox.js';
import { takePortions } from '../catalog/portions.js';
import { orderAcceptedV1, orderChannelUpdatedV1, orderPlacedV1 } from '../ordering/events.js';
import { isFinalStatus } from '../ordering/lifecycle.js';
import { computeTotals } from '../ordering/pricing.js';
import { cancelOrderRow, newPublicToken } from '../ordering/service.js';
import { paymentCapturedV1 } from '../settlement/events.js';
import { refreshPaid } from '../settlement/ledger.js';
import { parseLocationSettings } from '../shared/flags.js';
import { RESTO_VERTICAL, type RestoLocationRow } from '../tenant/service.js';
import { CHANNEL_NAME, channelsEnabled, getChannelAccount, withChannelToken, type ChannelAccount, type ChannelGateways } from './accounts.js';

type ChannelOrder = typeof restoChannelOrders.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;

const MINUTE = 60_000;
/** Plazo de cada app para tomar un pedido antes de cancelarlo sola. */
const ACCEPT_MS: Record<RestoChannelProvider, number> = { uber_eats: 11.5 * MINUTE, rappi: 6 * MINUTE };
const POLL_MS = 20_000;
const LEASE_MS = MINUTE;
const MAX_ATTEMPTS = 8;

const contextFor = (row: { accountId: string; locationId: string }, correlationId: string, now: Date, actor: CommandContext['actor'] = { type: 'system' }): CommandContext => ({
    actor, vertical: RESTO_VERTICAL, businessId: row.accountId, locationId: row.locationId, correlationId, causationId: null, now,
});
const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Una línea nuestra admite hasta 50 unidades; un pedido mayor se parte. */
function splitItem(item: ExternalItem): ExternalItem[] {
    const lines: ExternalItem[] = [];
    for (let left = item.quantity; left > 0; left -= 50) lines.push({ ...item, quantity: Math.min(left, 50) });
    return lines;
}

/** Guarda el pedido con los montos de la app. Repetible: el mismo pedido entra una sola vez. */
export async function importChannelOrder(db: any, account: ChannelAccount, external: ExternalOrder, correlationId: string): Promise<DomainEventEnvelope[]> {
    return db.transaction(async (tx: any) => {
        const [location]: RestoLocationRow[] = await tx.select().from(restoLocations).where(eq(restoLocations.id, account.locationId)).limit(1).for('update');
        if (!location || !channelsEnabled(location)) return [];
        const provider = account.provider;
        const [known] = await tx.select({ id: restoChannelOrders.orderId }).from(restoChannelOrders)
            .where(and(eq(restoChannelOrders.locationId, location.id), eq(restoChannelOrders.provider, provider), eq(restoChannelOrders.externalId, external.externalId))).limit(1);
        if (known) return [];
        if (external.currency && external.currency !== location.currency) {
            console.error('[resto] pedido de una app en otra moneda', { provider, currency: external.currency });
            await tx.update(restoChannelAccounts).set({ lastError: `Llegó un pedido en ${external.currency} y tu local usa ${location.currency}.` }).where(eq(restoChannelAccounts.id, account.id));
            return [];
        }
        const now = new Date();
        const settings = parseLocationSettings(location.settings);
        const products: Array<{ id: string; name: string; stationId: string | null }> = await tx.select({ id: restoProducts.id, name: restoProducts.name, stationId: restoCategories.stationId }).from(restoProducts)
            .leftJoin(restoCategories, eq(restoCategories.id, restoProducts.categoryId)).where(eq(restoProducts.accountId, location.accountId));
        const byName = new Map(products.map((product) => [plain(product.name), product.id]));
        const byId = new Map(products.map((product) => [product.id, product]));
        const lines = external.items.flatMap(splitItem).map((line) => ({ ...line, productId: line.reference && byId.has(line.reference) ? line.reference : byName.get(plain(line.name)) ?? null }));
        const discountMinor = Math.min(external.discountMinor, external.subtotalMinor);
        // El cliente ya pagó el precio de la app, con impuesto: aquí solo se separa.
        const totals = computeTotals(external.subtotalMinor - discountMinor, settings.taxRateBasisPoints, true);
        const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoOrders.number}) + 1, 1)::int` }).from(restoOrders).where(eq(restoOrders.locationId, location.id));
        const accepted = account.autoAccept || external.state !== 'new';
        const [order]: OrderRow[] = await tx.insert(restoOrders).values({
            accountId: location.accountId, locationId: location.id, number: next, channel: 'takeaway', source: provider,
            status: accepted ? 'preparing' : 'received', acceptedAt: accepted ? now : null, trackingToken: newPublicToken(),
            customerName: external.customerName, scheduledFor: external.readyFor, note: external.note, currency: location.currency, pricesIncludeTax: true,
            subtotalMinor: external.subtotalMinor, discountMinor, discountReason: discountMinor > 0 ? `Promoción en ${CHANNEL_NAME[provider]}` : null,
            taxMinor: totals.taxMinor, totalMinor: totals.totalMinor, itemCount: lines.reduce((sum, line) => sum + line.quantity, 0), placedAt: now, updatedAt: now,
        }).returning();
        await tx.insert(restoOrderItems).values(lines.map((line, position) => ({
            orderId: order.id,
            productId: line.productId,
            stationId: line.productId ? byId.get(line.productId)!.stationId : null,
            name: line.name, basePriceMinor: line.basePriceMinor, unitPriceMinor: line.unitPriceMinor, modifiers: line.modifiers,
            quantity: line.quantity, note: line.note, lineTotalMinor: line.unitPriceMinor * line.quantity, position,
        })));
        await tx.insert(restoChannelOrders).values({
            orderId: order.id, accountId: location.accountId, locationId: location.id, provider, externalId: external.externalId, displayId: external.displayId,
            state: external.state === 'new' ? 'new' : 'accepted', wanted: accepted ? 'accepted' : null,
            nextAttemptAt: external.state === 'new' && accepted ? now : null,
            acceptBy: new Date(external.placedAt.getTime() + ACCEPT_MS[provider]),
        });
        await tx.update(restoChannelAccounts).set({ lastOrderAt: now, lastError: null }).where(eq(restoChannelAccounts.id, account.id));

        const context = contextFor({ accountId: location.accountId, locationId: location.id }, correlationId, now, { type: 'public' });
        const events: DomainEventEnvelope[] = [buildEvent(orderPlacedV1, context, {
            aggregateId: order.id, payload: { number: order.number, channel: 'takeaway', tableId: null, itemCount: order.itemCount, totalMinor: order.totalMinor, currency: order.currency },
        })];
        if (accepted) events.push(buildEvent(orderAcceptedV1, { ...context, actor: { type: 'system' } }, { aggregateId: order.id, payload: { version: order.version, from: 'received' } }));
        events.push(...await takePortions(tx, context, location.id, lines));
        if (order.totalMinor > 0) events.push(await recordPlatformPayment(tx, context, order, now));
        await writeOutbox(tx, events);
        return events;
    });
}

/** La app ya le cobró al cliente y después le paga al local: la venta cuenta, el efectivo no. */
async function recordPlatformPayment(tx: any, context: CommandContext, order: OrderRow, now: Date): Promise<DomainEventEnvelope> {
    const [shift] = await tx.select({ id: restoShifts.id }).from(restoShifts).where(and(eq(restoShifts.locationId, order.locationId), eq(restoShifts.status, 'open'))).limit(1).for('share');
    const [payment] = await tx.insert(restoPayments).values({
        accountId: order.accountId, locationId: order.locationId, shiftId: shift?.id ?? null, method: 'platform', status: 'captured',
        amountMinor: order.totalMinor, tipMinor: 0, currency: order.currency, capturedAt: now, createdAt: now, updatedAt: now,
    }).returning();
    await tx.insert(restoPaymentOrders).values({ paymentId: payment.id, orderId: order.id, amountMinor: order.totalMinor });
    await refreshPaid(tx, [order.id], now);
    return buildEvent(paymentCapturedV1, { ...context, actor: { type: 'system' } }, {
        aggregateId: payment.id,
        payload: { orderIds: [order.id], method: 'platform', amountMinor: order.totalMinor, tipMinor: 0, currency: order.currency, shiftId: shift?.id ?? null, needsReview: false },
    });
}

/** La app canceló el pedido, o venció el plazo para tomarlo. */
export async function cancelFromChannel(db: any, orderId: string, reason: string, correlationId: string): Promise<DomainEventEnvelope[]> {
    return db.transaction(async (tx: any) => {
        const [row]: Array<{ order: OrderRow; location: RestoLocationRow }> = await tx.select({ order: restoOrders, location: restoLocations }).from(restoOrders)
            .innerJoin(restoLocations, eq(restoLocations.id, restoOrders.locationId)).where(eq(restoOrders.id, orderId)).limit(1).for('update', { of: restoOrders });
        const [link]: ChannelOrder[] = await tx.select().from(restoChannelOrders).where(eq(restoChannelOrders.orderId, orderId)).limit(1).for('update');
        if (!row || !link || link.state === 'cancelled') return [];
        const now = new Date();
        const name = CHANNEL_NAME[link.provider];
        const served = row.order.status === 'closed' || row.order.status === 'served';
        await tx.update(restoChannelOrders).set({
            state: 'cancelled', nextAttemptAt: null, updatedAt: now,
            lastError: served ? `${name} lo canceló después de entregado. Revisa ahí si te lo pagan.` : null,
        }).where(eq(restoChannelOrders.orderId, orderId));
        const context = contextFor(row.order, correlationId, now);
        const events = served || isFinalStatus(row.order.status as never)
            ? [buildEvent(orderChannelUpdatedV1, context, { aggregateId: orderId, payload: { provider: link.provider, state: 'cancelled' } })]
            : (await cancelOrderRow(tx, context, row.location, row.order, reason)).events;
        await writeOutbox(tx, events);
        return events;
    });
}

/** Lee un pedido en Uber Eats y lo deja igual aquí: lo suma, o lo anula si allá se canceló. */
export async function syncChannelOrder(db: any, gateways: ChannelGateways, account: ChannelAccount, externalId: string, correlationId: string): Promise<DomainEventEnvelope[]> {
    const gateway = gateways[account.provider];
    const external = await withChannelToken(db, gateway, account, (token) => gateway.getOrder!(token, externalId));
    if (external.externalId !== externalId || external.storeId !== account.storeId) return [];
    if (external.state === 'cancelled') {
        const link = await findLink(db, account, externalId);
        return link ? cancelFromChannel(db, link.orderId, `Cancelado en ${CHANNEL_NAME[account.provider]}`, correlationId) : [];
    }
    return external.state === 'finished' ? [] : importChannelOrder(db, account, external, correlationId);
}

export async function findLink(db: any, account: ChannelAccount, externalId: string): Promise<ChannelOrder | null> {
    const [row] = await db.select().from(restoChannelOrders).where(and(
        eq(restoChannelOrders.locationId, account.locationId), eq(restoChannelOrders.provider, account.provider), eq(restoChannelOrders.externalId, externalId),
    )).limit(1);
    return row ?? null;
}

/** Lo que hace el equipo en su pantalla se avisa a la app. */
const WANTED: Record<string, 'accepted' | 'ready' | 'cancelled'> = { 'order.accepted': 'accepted', 'order.ready': 'ready', 'order.served': 'ready', 'order.closed': 'ready', 'order.cancelled': 'cancelled' };
export const restoChannelHandler: OutboxHandler = {
    name: 'resto.channels',
    accepts: (event) => event.vertical === 'resto' && event.type in WANTED,
    async handle(event, tx) {
        const wanted = WANTED[event.type];
        await tx.update(restoChannelOrders).set({ wanted, attempts: 0, nextAttemptAt: new Date(), updatedAt: new Date() }).where(and(
            eq(restoChannelOrders.orderId, event.aggregateId),
            // Solo avanza: un aviso atrasado no deshace uno posterior.
            inArray(restoChannelOrders.state, wanted === 'accepted' ? ['new'] : wanted === 'ready' ? ['new', 'accepted'] : ['new', 'accepted', 'ready']),
            sql`coalesce(${restoChannelOrders.wanted}, '') NOT IN (${sql.raw(wanted === 'accepted' ? "'accepted', 'ready', 'cancelled'" : wanted === 'ready' ? "'ready', 'cancelled'" : "'cancelled'")})`,
        ));
    },
};

async function settle(db: any, row: ChannelOrder, changes: Partial<ChannelOrder>, notify: boolean): Promise<void> {
    await db.transaction(async (tx: any) => {
        const now = new Date();
        const [updated]: ChannelOrder[] = await tx.update(restoChannelOrders).set({
            ...changes,
            // Mientras se avisaba, el equipo pudo avanzar otro paso.
            nextAttemptAt: changes.state && changes.nextAttemptAt === null
                ? sql`case when ${restoChannelOrders.wanted} is distinct from ${row.wanted}::varchar then ${now.toISOString()}::timestamptz end` as never
                : changes.nextAttemptAt,
            updatedAt: now,
        }).where(and(eq(restoChannelOrders.orderId, row.orderId), eq(restoChannelOrders.state, row.state))).returning();
        if (!updated || !notify) return;
        await writeOutbox(tx, [buildEvent(orderChannelUpdatedV1, contextFor(row, row.orderId, now), { aggregateId: row.orderId, payload: { provider: row.provider, state: updated.state } })]);
    });
}

/** Avisa a la app el siguiente paso de un pedido. `false` si no hay nada pendiente. */
export async function processNextChannelOrder(db: any, gateways: ChannelGateways, now = new Date()): Promise<boolean> {
    const row: ChannelOrder | null = await db.transaction(async (tx: any) => {
        const [next]: ChannelOrder[] = await tx.select().from(restoChannelOrders).where(lte(restoChannelOrders.nextAttemptAt, now))
            .orderBy(asc(restoChannelOrders.nextAttemptAt)).limit(1).for('update', { skipLocked: true });
        if (!next) return null;
        const [claimed] = await tx.update(restoChannelOrders).set({ nextAttemptAt: new Date(now.getTime() + LEASE_MS), attempts: next.attempts + 1 }).where(eq(restoChannelOrders.orderId, next.orderId)).returning();
        return claimed;
    });
    if (!row) return false;
    const name = CHANNEL_NAME[row.provider];
    const gateway = gateways[row.provider];
    const account = await getChannelAccount(db, row.locationId, row.provider);
    const stop = (lastError: string) => settle(db, row, { nextAttemptAt: null, lastError }, true);
    if (!account) return stop(`${name} ya no está conectada. Avísale desde su app.`).then(() => true);

    /** Un paso a la vez: no se puede avisar "listo" sin haberlo tomado. */
    const to: RestoChannelState = row.wanted === 'cancelled' ? 'cancelled' : row.state === 'new' ? 'accepted' : 'ready';
    const more = to === 'accepted' && row.wanted === 'ready';
    try {
        if (to === 'cancelled' && row.state !== 'new' && !gateway.cancel) return stop(`${name} no permite cancelar desde aquí un pedido ya tomado. Cancélalo en su app.`).then(() => true);
        await withChannelToken(db, gateway, account, async (token) => {
            if (to === 'accepted') return gateway.accept(token, row.externalId, account.prepMinutes, row.orderId);
            if (to === 'ready') return gateway.ready?.(token, row.externalId);
            const [order] = await db.select({ reason: restoOrders.cancelReason }).from(restoOrders).where(eq(restoOrders.id, row.orderId)).limit(1);
            const reason = order?.reason ?? 'El local no puede prepararlo';
            return row.state === 'new' ? gateway.reject(token, row.externalId, reason) : gateway.cancel!(token, row.externalId, reason);
        });
        await settle(db, row, { state: to, attempts: 0, lastError: null, nextAttemptAt: more ? now : null }, true);
    } catch (error) {
        console.warn('[resto] no se pudo avisar a la app de delivery', row.provider, row.orderId, error instanceof Error ? error.message : error);
        const late = to === 'accepted' && now > row.acceptBy;
        if ((!(error instanceof DeliveryAppError) || error.transient) && row.attempts < MAX_ATTEMPTS && !late) {
            await settle(db, row, { nextAttemptAt: new Date(now.getTime() + Math.min(5_000 * 2 ** (row.attempts - 1), 5 * MINUTE)) }, false);
        } else if (gateway.getOrder && await resolveByReading(db, gateways, account, row, to)) {
            // El aviso anterior sí había llegado, o la app ya lo canceló.
        } else {
            await stop(to === 'cancelled' ? `${name} no recibió la cancelación. Cancélalo en su app.` : to === 'ready' ? `${name} no recibió el aviso de listo.` : `${name} no confirmó que lo tomaste. Revísalo en su app antes de prepararlo.`);
        }
    }
    return true;
}

async function resolveByReading(db: any, gateways: ChannelGateways, account: ChannelAccount, row: ChannelOrder, to: RestoChannelState): Promise<boolean> {
    try {
        const external = await withChannelToken(db, gateways[row.provider], account, (token) => gateways[row.provider].getOrder!(token, row.externalId));
        if (external.state === 'cancelled') {
            await cancelFromChannel(db, row.orderId, `Cancelado en ${CHANNEL_NAME[row.provider]}`, row.orderId);
            return true;
        }
        if (to !== 'accepted' || external.state === 'new') return false;
        await settle(db, row, { state: 'accepted', attempts: 0, lastError: null, nextAttemptAt: null }, true);
        return true;
    } catch {
        return false;
    }
}

/** Nadie lo tomó a tiempo: la app ya lo canceló sola. */
export async function expireChannelOrders(db: any, now = new Date()): Promise<boolean> {
    const rows: ChannelOrder[] = await db.select().from(restoChannelOrders).where(and(
        eq(restoChannelOrders.state, 'new'), isNull(restoChannelOrders.wanted), lt(restoChannelOrders.acceptBy, new Date(now.getTime() - 30_000)),
    )).limit(20);
    for (const row of rows) await cancelFromChannel(db, row.orderId, `Venció el plazo para tomarlo en ${CHANNEL_NAME[row.provider]}`, row.orderId);
    return rows.length > 0;
}

/** Consulta los pedidos nuevos de una tienda (Rappi). `false` si a ninguna le toca. */
export async function pollNextChannel(db: any, gateways: ChannelGateways, now = new Date()): Promise<boolean> {
    const claimed: ChannelAccount | null = await db.transaction(async (tx: any) => {
        const [row]: ChannelAccount[] = await tx.select().from(restoChannelAccounts).where(lte(restoChannelAccounts.nextPollAt, now))
            .orderBy(asc(restoChannelAccounts.nextPollAt)).limit(1).for('update', { skipLocked: true });
        if (!row) return null;
        await tx.update(restoChannelAccounts).set({ nextPollAt: new Date(now.getTime() + POLL_MS) }).where(eq(restoChannelAccounts.id, row.id));
        return row;
    });
    if (!claimed) return false;
    const account = await getChannelAccount(db, claimed.locationId, claimed.provider);
    const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(eq(restoLocations.id, claimed.locationId)).limit(1);
    if (!account || !location || location.status !== 'active' || !channelsEnabled(location)) return true;
    const name = CHANNEL_NAME[account.provider];
    try {
        const orders = await withChannelToken(db, gateways[account.provider], account, (token) => gateways[account.provider].listNew!(token, account.storeId, location.currency));
        for (const order of orders) await importChannelOrder(db, account, order, account.id);
        if (account.lastError && orders.length === 0) await db.update(restoChannelAccounts).set({ lastError: null }).where(eq(restoChannelAccounts.id, account.id));
    } catch (error) {
        const denied = error instanceof DeliveryAppError && !error.transient;
        console.warn('[resto] no se pudieron leer pedidos', account.provider, account.locationId, error instanceof Error ? error.message : error);
        await db.update(restoChannelAccounts).set({
            lastError: denied ? `${name} rechazó la conexión. Vuelve a conectarla.` : `${name} no responde. Seguimos intentando.`,
            nextPollAt: new Date(now.getTime() + (denied ? 5 * MINUTE : MINUTE)),
        }).where(eq(restoChannelAccounts.id, account.id));
    }
    return true;
}

export function startChannelWorker(db: any, gateways: ChannelGateways, options: { onProcessed?: () => void } = {}): { stop: () => void } {
    let stopped = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // Consultar una tienda lenta no debe atrasar los avisos de las demás.
    const loop = (step: () => Promise<boolean>, idleMs: number) => {
        const schedule = (delay: number) => {
            if (stopped) return;
            const timer = setTimeout(async () => {
                timers.delete(timer);
                let worked = false;
                try {
                    worked = await step();
                    if (worked) options.onProcessed?.();
                } catch (error) {
                    console.error('[resto] apps de delivery', error);
                }
                schedule(worked ? 0 : idleMs);
            }, delay);
            timer.unref?.();
            timers.add(timer);
        };
        schedule(idleMs);
    };
    loop(() => processNextChannelOrder(db, gateways), 1500);
    loop(() => pollNextChannel(db, gateways), 3000);
    loop(() => expireChannelOrders(db), 15_000);
    return { stop: () => { stopped = true; timers.forEach(clearTimeout); } };
}

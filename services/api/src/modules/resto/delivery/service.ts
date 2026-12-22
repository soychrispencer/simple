import { and, eq, inArray, isNotNull, lt, notInArray, sql } from 'drizzle-orm';
import {
    restoDeliveryDispatch,
    restoLocations,
    restoOrderItems,
    restoOrders,
    type RestoDeliveryAddress,
    type RestoDeliveryStatus,
    type RestoOrderStatus,
} from '../../../db/schema/resto.js';
import { isLocalHostname } from '../../mercadopago/checkout-helpers.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { UberDirectError, type UberDirectDelivery, type UberDirectGateway, type UberDirectQuote } from '../../uber-direct/service.js';
import type { UberDirectNotification } from '../../uber-direct/webhook-handler.js';
import { orderClosedV1, orderServedV1 } from '../ordering/events.js';
import { canTransition, isFinalStatus } from '../ordering/lifecycle.js';
import { insertOrder, publicOrderView, PUBLIC_TOKEN_RE, type PublicCommandBase, type PublicOrderDto } from '../ordering/public.js';
import type { PlaceDeliveryOrderInput } from '../ordering/schemas.js';
import { orderView, transitionOrderRow, type OrderDto } from '../ordering/service.js';
import { createPaymentLink } from '../settlement/mercadopago.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { loadLocationForActor, requirePermission, RESTO_VERTICAL, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { deleteUberDirectAccount, getUberDirectAccount, saveUberDirectAccount, withUberDirect, type UberDirectAccount } from './account.js';
import { deliveryStatusChangedV1 } from './events.js';
import { normalizePhone } from './phone.js';
import type { ConnectUberDirectInput, DeliveryQuoteInput, RequestDeliveryInput } from './schemas.js';
import { openingStatus } from '../shared/hours.js';
import { ACTIVE_DELIVERY_STATUSES, lockDispatchOf, resolveDeliverySetup, type DeliverySetup, type DispatchRow } from './store.js';

type OrderRow = typeof restoOrders.$inferSelect;

/** Freno a abusos: pedidos sin tomar con el mismo teléfono. */
export const MAX_PENDING_ORDERS_PER_PHONE = 3;
/** Uber recuerda la clave de idempotencia 60 minutos; pasado ese plazo, repetirla crearía otra entrega. */
const UBER_IDEMPOTENCY_MS = 55 * 60_000;
/** Mientras una solicitud está en curso, un segundo clic no la repite. */
const REQUEST_IN_FLIGHT_MS = 20_000;
const REQUESTABLE: readonly RestoDeliveryStatus[] = ['waiting', 'canceled', 'returned'];
const TERMINAL: readonly RestoDeliveryStatus[] = ['delivered', 'canceled', 'returned'];

const externalIdOf = (row: { id: string; attempt: number }) => `${row.id}:${row.attempt}`;

/** Traduce los errores de Uber a algo accionable. El detalle técnico queda en el registro. */
function explain(error: unknown, action: string): DomainError {
    if (error instanceof DomainError) return error;
    console.error(`[resto] Uber Direct: ${action}`, error instanceof UberDirectError ? { status: error.status, code: error.code, message: error.message } : error);
    if (error instanceof UberDirectError) {
        if (error.status === 400) return new DomainError('conflict', 'Uber Direct no puede hacer este reparto. Revisa la dirección: puede estar fuera de cobertura.', { reason: 'undeliverable' });
        if ([401, 402, 403, 404].includes(error.status)) return new DomainError('conflict', 'Uber Direct rechazó la cuenta del local. Revisa la conexión en Delivery.', { reason: 'uber_account' });
    }
    return new DomainError('conflict', 'Uber Direct no respondió. Inténtalo de nuevo en un momento.', { reason: 'uber_unavailable' });
}

// ── Conexión ─────────────────────────────────────────────────────────────────

export type DeliveryConnectionDto = {
    connected: boolean;
    customerId: string | null;
    testMode: boolean;
    connectedAt: string | null;
    /** Uber puede avisar los cambios de estado; sin esto se consultan desde el panel. */
    webhookReady: boolean;
    /** null en un entorno local: Uber necesita una dirección pública. */
    webhookUrl: string | null;
};

export async function loadDeliveryLocation(dbOrTx: any, actor: RestoActor, locationId: string): Promise<RestoLocationRow> {
    const location = await loadLocationForActor(dbOrTx, actor, locationId);
    const settings = parseLocationSettings(location.settings);
    if (!isRestoFeatureEnabled(settings, 'delivery') || !isRestoFeatureEnabled(settings, 'ordering')) {
        throw new DomainError('feature_disabled', 'El delivery aún no está disponible para este local.');
    }
    return location;
}

export async function getDeliveryConnection(db: any, actor: RestoActor): Promise<DeliveryConnectionDto> {
    const account = await getUberDirectAccount(db, actor.businessId);
    const base = (process.env.API_BASE_URL ?? '').trim().replace(/\/$/, '');
    const isPublic = base !== '' && !isLocalHostname(new URL(base).hostname);
    return {
        connected: Boolean(account),
        customerId: account?.customerId ?? null,
        testMode: account?.testMode ?? false,
        connectedAt: account?.connectedAt.toISOString() ?? null,
        webhookReady: Boolean(account?.webhookSigningKey),
        webhookUrl: isPublic ? `${base}/api/resto/v1/public/uber-direct/webhook/${actor.businessId}` : null,
    };
}

/** Comprueba las credenciales con Uber antes de guardarlas. */
export async function connectUberDirect(db: any, gateway: UberDirectGateway, actor: RestoActor, input: ConnectUberDirectInput): Promise<void> {
    requirePermission(actor, 'location:manage');
    let token;
    try {
        token = await gateway.requestToken(input.clientId, input.clientSecret);
        await gateway.verifyCustomer({ customerId: input.customerId, accessToken: token.accessToken });
    } catch (error) {
        const rejected = error instanceof UberDirectError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
        if (!rejected) throw explain(error, 'conectar la cuenta');
        const message = token ? 'Ese Customer ID no corresponde a estas credenciales.' : 'Uber Direct no reconoce el Client ID o el Client Secret.';
        throw new DomainError('validation', message, { fieldErrors: { [token ? 'customerId' : 'clientSecret']: message } });
    }
    await saveUberDirectAccount(db, actor.businessId, actor.userId, input, token);
}

/** Sin la cuenta no se podría seguir ni cancelar un reparto que ya está en la calle. */
export async function disconnectUberDirect(db: any, actor: RestoActor): Promise<void> {
    requirePermission(actor, 'location:manage');
    const [active] = await db.select({ id: restoDeliveryDispatch.id }).from(restoDeliveryDispatch)
        .where(and(eq(restoDeliveryDispatch.accountId, actor.businessId), inArray(restoDeliveryDispatch.status, [...ACTIVE_DELIVERY_STATUSES])))
        .limit(1);
    if (active) throw new DomainError('conflict', 'Hay repartos en curso. Espera a que terminen para desconectar Uber Direct.', { reason: 'delivery_active' });
    await deleteUberDirectAccount(db, actor.businessId);
}

// ── Cotización y pedido del cliente ──────────────────────────────────────────

async function resolvePublicDelivery(dbOrTx: any, slug: string, options: { forUpdate?: boolean } = {}): Promise<{ location: RestoLocationRow; setup: DeliverySetup }> {
    const unavailable = () => new DomainError('not_found', 'Este local no está recibiendo pedidos con despacho.');
    let query = dbOrTx.select().from(restoLocations)
        .where(and(sql`lower(${restoLocations.slug}) = lower(${slug})`, eq(restoLocations.status, 'active')))
        .limit(1);
    if (options.forUpdate) query = query.for('update');
    const [location]: RestoLocationRow[] = await query;
    if (!location) throw unavailable();
    const settings = parseLocationSettings(location.settings);
    if (!settings.publicMenu || !isRestoFeatureEnabled(settings, 'public_menu') || !isRestoFeatureEnabled(settings, 'catalog')) throw unavailable();
    const setup = await resolveDeliverySetup(dbOrTx, location);
    if (!setup) throw unavailable();
    return { location, setup };
}

async function quoteWithUber(
    db: any,
    gateway: UberDirectGateway,
    account: UberDirectAccount,
    location: RestoLocationRow,
    pickup: DeliverySetup['pickup'],
    dropoff: { address: RestoDeliveryAddress; phone: string },
): Promise<UberDirectQuote> {
    const quote = await withUberDirect(db, gateway, account, (auth) => gateway.createQuote(auth, {
        pickup: pickupAddress(pickup, location),
        dropoff: dropoff.address,
        pickupPhone: pickup.phone,
        dropoffPhone: dropoff.phone,
    }));
    if (quote.currency !== location.currency) {
        console.error('[resto] Uber Direct cotizó en otra moneda', { expected: location.currency, received: quote.currency });
        throw new DomainError('conflict', 'Uber Direct cotizó en otra moneda. Avísale al local.', { reason: 'currency_mismatch' });
    }
    return quote;
}

function pickupAddress(pickup: DeliverySetup['pickup'], location: RestoLocationRow): RestoDeliveryAddress {
    return { street: pickup.street, unit: null, city: pickup.city, state: pickup.state, zip: pickup.zip, country: location.countryCode };
}

export type PublicDeliveryQuoteDto = { quoteId: string; feeMinor: number; currency: string; etaMinutes: number | null; expiresAt: string };

export async function quotePublicDelivery(db: any, gateway: UberDirectGateway, slug: string, input: DeliveryQuoteInput): Promise<PublicDeliveryQuoteDto> {
    const { location, setup } = await resolvePublicDelivery(db, slug);
    // Solo se frena al cotizar: quien ya vio su costo alcanza a confirmar aunque el local acabe de cerrar.
    const { openingHours } = parseLocationSettings(location.settings);
    if (openingHours && !openingStatus(openingHours, location.timezone).open) {
        throw new DomainError('conflict', 'El local está cerrado en este momento. Vuelve a intentarlo en su horario de atención.', { reason: 'closed' });
    }
    const phone = normalizePhone(input.phone, location.countryCode);
    if (!phone) throw new DomainError('validation', 'Revisa tu teléfono.', { fieldErrors: { phone: 'Revisa el número: el repartidor te llamará ahí.' } });
    // Uber Direct reparte dentro de la ciudad: la región es la misma del local.
    const address: RestoDeliveryAddress = { street: input.street, unit: input.unit, city: input.city, state: setup.pickup.state, zip: null, country: location.countryCode };
    const account = await getUberDirectAccount(db, location.accountId) as UberDirectAccount;
    let quote: UberDirectQuote;
    try {
        quote = await quoteWithUber(db, gateway, account, location, setup.pickup, { address, phone });
    } catch (error) {
        const explained = explain(error, 'cotizar');
        const reason = explained.details?.reason;
        if (reason === 'undeliverable') throw new DomainError('conflict', 'No llegamos a esa dirección. Revisa que esté bien escrita o prueba con otra.', { reason });
        // Al cliente no le sirve saber que falla la cuenta del local.
        if (reason === 'uber_account') throw new DomainError('conflict', 'El despacho no está disponible en este momento. Contacta al local.', { reason: 'uber_unavailable' });
        throw explained;
    }
    // Las cotizaciones que nadie confirmó llevan datos personales: no se conservan.
    await db.delete(restoDeliveryDispatch).where(and(
        eq(restoDeliveryDispatch.locationId, location.id),
        eq(restoDeliveryDispatch.status, 'quoted'),
        lt(restoDeliveryDispatch.createdAt, new Date(Date.now() - 24 * 60 * 60_000)),
    ));
    const [row]: DispatchRow[] = await db.insert(restoDeliveryDispatch).values({
        accountId: location.accountId,
        locationId: location.id,
        recipientName: input.name,
        recipientPhone: phone,
        address,
        notes: input.notes,
        currency: quote.currency,
        feeMinor: quote.feeMinor,
        providerFeeMinor: quote.feeMinor,
        quoteId: quote.id,
        quoteExpiresAt: quote.expiresAt,
        etaMinutes: quote.etaMinutes,
    }).returning();
    return { quoteId: row.id, feeMinor: row.feeMinor, currency: row.currency, etaMinutes: row.etaMinutes, expiresAt: row.quoteExpiresAt.toISOString() };
}

/** El costo del reparto sale de la cotización guardada, nunca de lo que mande el navegador. */
export async function placeDeliveryOrderCommand(
    tx: any,
    slug: string,
    input: PlaceDeliveryOrderInput,
    base: PublicCommandBase,
): Promise<{ value: PublicOrderDto; events: DomainEventEnvelope[] }> {
    const { location } = await resolvePublicDelivery(tx, slug, { forUpdate: true });
    const [dispatch]: DispatchRow[] = await tx.select().from(restoDeliveryDispatch)
        .where(and(eq(restoDeliveryDispatch.id, input.quoteId), eq(restoDeliveryDispatch.locationId, location.id)))
        .limit(1)
        .for('update');
    const now = base.now ?? new Date();
    if (!dispatch || dispatch.status !== 'quoted' || dispatch.quoteExpiresAt <= now) {
        throw new DomainError('conflict', 'El costo del despacho venció. Lo calculamos de nuevo.', { reason: 'quote_expired' });
    }
    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(restoDeliveryDispatch)
        .innerJoin(restoOrders, eq(restoOrders.id, restoDeliveryDispatch.orderId))
        .where(and(
            eq(restoDeliveryDispatch.locationId, location.id),
            eq(restoDeliveryDispatch.recipientPhone, dispatch.recipientPhone),
            eq(restoOrders.status, 'received'),
        ));
    if (pending >= MAX_PENDING_ORDERS_PER_PHONE) {
        throw new DomainError('conflict', 'Ya tienes varios pedidos sin confirmar en este local. Espera a que los tomen o llama al local.');
    }
    const { order, items, events } = await insertOrder(tx, location, input, {
        channel: 'delivery',
        table: null,
        customerName: dispatch.recipientName,
        deliveryFeeMinor: dispatch.feeMinor,
    }, base);
    await tx.update(restoDeliveryDispatch).set({ orderId: order.id, status: 'waiting', updatedAt: now }).where(eq(restoDeliveryDispatch.id, dispatch.id));
    return { value: await publicOrderView(tx, order, items, location), events };
}

/** El cliente paga su despacho en línea. Solo delivery: en mesa cobra el equipo. */
export async function requestPublicPaymentCommand(
    tx: any,
    trackingToken: string,
    base: PublicCommandBase,
): Promise<{ value: { paymentId: string }; events: DomainEventEnvelope[] }> {
    const { order, location } = await loadPublicDeliveryOrder(tx, trackingToken);
    return createPaymentLink(tx, {
        actor: { type: 'public' },
        vertical: RESTO_VERTICAL,
        businessId: location.accountId,
        locationId: location.id,
        correlationId: base.correlationId,
        causationId: base.causationId,
        now: base.now,
    }, location, { orderIds: [order.id], split: null, tipMinor: 0, expectedAmountMinor: null }, null);
}

export async function loadPublicDeliveryOrder(dbOrTx: any, trackingToken: string): Promise<{ order: OrderRow; location: RestoLocationRow }> {
    const notFound = () => new DomainError('not_found', 'No encontramos este pedido.');
    if (!PUBLIC_TOKEN_RE.test(trackingToken)) throw notFound();
    const [order]: OrderRow[] = await dbOrTx.select().from(restoOrders).where(eq(restoOrders.trackingToken, trackingToken)).limit(1);
    if (!order || order.channel !== 'delivery') throw notFound();
    const [location]: RestoLocationRow[] = await dbOrTx.select().from(restoLocations).where(eq(restoLocations.id, order.locationId)).limit(1);
    if (!location || !isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) throw notFound();
    return { order, location };
}

// ── Reparto ──────────────────────────────────────────────────────────────────

async function loadDispatchOf(db: any, location: RestoLocationRow, orderId: string): Promise<{ order: OrderRow; dispatch: DispatchRow }> {
    const [found] = await db.select({ order: restoOrders, dispatch: restoDeliveryDispatch }).from(restoDeliveryDispatch)
        .innerJoin(restoOrders, eq(restoOrders.id, restoDeliveryDispatch.orderId))
        .where(and(eq(restoOrders.id, orderId), eq(restoOrders.locationId, location.id)))
        .limit(1);
    if (!found) throw new DomainError('not_found', 'Ese pedido no tiene despacho.');
    return found;
}

async function requireAccount(db: any, accountId: string): Promise<UberDirectAccount> {
    const account = await getUberDirectAccount(db, accountId);
    if (!account) throw new DomainError('precondition_failed', 'Conecta tu cuenta de Uber Direct en Delivery.', { reason: 'uber_not_connected' });
    return account;
}

/** Uber no cobra contra entrega: despachar sin pago es dar la venta por perdida y lo decide el dueño. */
function assertRequestable(actor: RestoActor, location: RestoLocationRow, order: OrderRow, allowUnpaid: boolean): void {
    if (isFinalStatus(order.status as RestoOrderStatus)) {
        throw new DomainError('conflict', `El pedido #${order.number} ya está ${order.status === 'cancelled' ? 'anulado' : 'cerrado'}.`);
    }
    if (order.paidAt || !isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) return;
    if (allowUnpaid) return requirePermission(actor, 'location:manage');
    throw new DomainError('precondition_failed', 'Este pedido aún no está pagado y el repartidor no cobra. Cóbralo antes de pedir el despacho.', { reason: 'unpaid' });
}

/**
 * Pide el repartidor. La red queda fuera de las transacciones:
 *  1. si la cotización venció, se pide otra y se avisa si subió;
 *  2. se reserva la solicitud (`requesting`), así dos personas no piden dos;
 *  3. se crea la entrega con una clave de idempotencia propia del intento.
 * Sin respuesta segura queda en `requesting` y reintentar usa la misma clave.
 */
export async function requestDelivery(
    db: any,
    gateway: UberDirectGateway,
    actor: RestoActor,
    location: RestoLocationRow,
    orderId: string,
    input: RequestDeliveryInput,
    correlationId: string,
): Promise<DomainEventEnvelope[]> {
    requirePermission(actor, 'orders:write');
    const loaded = await loadDispatchOf(db, location, orderId);
    const { order } = loaded;
    let { dispatch } = loaded;
    const status = dispatch.status as RestoDeliveryStatus;
    const requestedMsAgo = dispatch.requestedAt ? Date.now() - dispatch.requestedAt.getTime() : Infinity;
    if (status === 'requesting' && requestedMsAgo < REQUEST_IN_FLIGHT_MS) {
        throw new DomainError('conflict', 'Ya se está pidiendo un repartidor. Espera unos segundos.', { reason: 'in_progress' });
    }
    if (status !== 'requesting' && !REQUESTABLE.includes(status)) return [];
    assertRequestable(actor, location, order, input.allowUnpaid);

    const pickup = parseLocationSettings(location.settings).deliveryPickup;
    if (!pickup) throw new DomainError('precondition_failed', 'Completa el punto de retiro en Delivery.', { reason: 'pickup_missing' });
    const account = await requireAccount(db, location.accountId);
    const retry = status === 'requesting' && requestedMsAgo < UBER_IDEMPOTENCY_MS;

    if (!retry && dispatch.quoteExpiresAt.getTime() < Date.now() + 60_000) {
        let quote: UberDirectQuote;
        try {
            quote = await quoteWithUber(db, gateway, account, location, pickup, { address: dispatch.address, phone: dispatch.recipientPhone });
        } catch (error) {
            throw explain(error, 'volver a cotizar');
        }
        const [updated]: DispatchRow[] = await db.update(restoDeliveryDispatch)
            .set({ quoteId: quote.id, quoteExpiresAt: quote.expiresAt, providerFeeMinor: quote.feeMinor, etaMinutes: quote.etaMinutes, updatedAt: new Date() })
            .where(and(eq(restoDeliveryDispatch.id, dispatch.id), eq(restoDeliveryDispatch.status, status), eq(restoDeliveryDispatch.attempt, dispatch.attempt)))
            .returning();
        if (!updated) throw new DomainError('conflict', 'Alguien más ya pidió el repartidor.', { reason: 'in_progress' });
        dispatch = updated;
    }
    if (!retry && dispatch.providerFeeMinor > Math.max(dispatch.feeMinor, input.acceptFeeMinor ?? 0)) {
        throw new DomainError('conflict', 'El despacho subió de precio desde que el cliente pidió.', {
            reason: 'fee_increased',
            chargedMinor: dispatch.feeMinor,
            feeMinor: dispatch.providerFeeMinor,
        });
    }

    const claimed = await db.transaction(async (tx: any) => {
        const [locked]: OrderRow[] = await tx.select().from(restoOrders).where(eq(restoOrders.id, order.id)).limit(1).for('update');
        const current = await lockDispatchOf(tx, order.id);
        if (!current || current.status !== status || current.attempt !== dispatch.attempt || current.requestedAt?.getTime() !== dispatch.requestedAt?.getTime()) {
            throw new DomainError('conflict', 'Alguien más ya pidió el repartidor.', { reason: 'in_progress' });
        }
        assertRequestable(actor, location, locked, input.allowUnpaid);
        const now = new Date();
        const [updated]: DispatchRow[] = await tx.update(restoDeliveryDispatch).set({
            status: 'requesting',
            attempt: retry ? current.attempt : current.attempt + 1,
            deliveryId: null,
            trackingUrl: null,
            courier: null,
            dropoffEta: null,
            providerUpdatedAt: null,
            lastError: null,
            requestedByUserId: actor.userId,
            requestedAt: now,
            updatedAt: now,
        }).where(eq(restoDeliveryDispatch.id, current.id)).returning();
        return updated;
    });

    const items: Array<typeof restoOrderItems.$inferSelect> = await db.select().from(restoOrderItems)
        .where(eq(restoOrderItems.orderId, order.id)).orderBy(restoOrderItems.position);
    let delivery: UberDirectDelivery;
    try {
        delivery = await withUberDirect(db, gateway, account, (auth) => gateway.createDelivery(auth, {
            quoteId: claimed.quoteId,
            idempotencyKey: externalIdOf(claimed),
            externalId: externalIdOf(claimed),
            reference: `Pedido #${order.number}`,
            pickup: { name: location.name, phone: pickup.phone, address: pickupAddress(pickup, location), notes: pickup.notes },
            dropoff: { name: claimed.recipientName, phone: claimed.recipientPhone, address: claimed.address, notes: claimed.notes },
            items: items.map((item) => ({ name: item.name, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor })),
            totalMinor: order.totalMinor - order.deliveryFeeMinor,
            currency: order.currency,
            simulateCourier: account.testMode,
        }));
    } catch (error) {
        const ambiguous = !(error instanceof UberDirectError) || error.ambiguous;
        const explained = ambiguous
            ? new DomainError('conflict', 'Uber Direct no confirmó la solicitud. Reintenta: no se pedirán dos repartidores.', { reason: 'delivery_unconfirmed' })
            : explain(error, 'pedir repartidor');
        if (ambiguous) console.error('[resto] Uber Direct no confirmó una entrega', claimed.id, error);
        await db.update(restoDeliveryDispatch).set({
            lastError: explained.message,
            // Un rechazo claro libera el despacho y obliga a cotizar de nuevo.
            ...(ambiguous ? {} : { status: 'waiting', quoteExpiresAt: new Date() }),
            updatedAt: new Date(),
        }).where(and(eq(restoDeliveryDispatch.id, claimed.id), eq(restoDeliveryDispatch.attempt, claimed.attempt), eq(restoDeliveryDispatch.status, 'requesting')));
        throw explained;
    }
    return applyProviderDelivery(db, claimed.id, delivery, correlationId);
}

/**
 * Aplica lo que dice Uber sobre una entrega. Llega desde la solicitud, el webhook y la
 * consulta manual; repetirla o recibirla desordenada no hace retroceder nada.
 */
export async function applyProviderDelivery(db: any, dispatchId: string, provider: UberDirectDelivery, correlationId: string): Promise<DomainEventEnvelope[]> {
    return db.transaction(async (tx: any) => {
        const [peek]: DispatchRow[] = await tx.select().from(restoDeliveryDispatch).where(eq(restoDeliveryDispatch.id, dispatchId)).limit(1);
        if (!peek?.orderId) return [];
        const [order]: OrderRow[] = await tx.select().from(restoOrders).where(eq(restoOrders.id, peek.orderId)).limit(1).for('update');
        const row = await lockDispatchOf(tx, order.id) as DispatchRow;
        const isOurs = row.deliveryId ? row.deliveryId === provider.id : provider.externalId === externalIdOf(row) || row.status === 'requesting' && !provider.externalId;
        if (!isOurs) return [];
        const from = row.status as RestoDeliveryStatus;
        if (TERMINAL.includes(from)) return [];
        if (row.providerUpdatedAt && provider.updatedAt && provider.updatedAt < row.providerUpdatedAt) return [];
        const to: RestoDeliveryStatus = provider.status ?? (from === 'requesting' ? 'pending' : from);
        // Sin reparto en curso, el mapa y la hora de llegada ya no dicen nada cierto.
        const failed = to === 'canceled' || to === 'returned';
        const now = new Date();
        await tx.update(restoDeliveryDispatch).set({
            status: to,
            deliveryId: provider.id,
            trackingUrl: failed ? null : provider.trackingUrl ?? row.trackingUrl,
            courier: failed ? null : provider.courier,
            dropoffEta: failed ? null : provider.dropoffEta ?? row.dropoffEta,
            liveMode: provider.liveMode ?? row.liveMode,
            providerFeeMinor: provider.feeMinor ?? row.providerFeeMinor,
            providerUpdatedAt: provider.updatedAt ?? row.providerUpdatedAt,
            lastError: null,
            deliveredAt: to === 'delivered' ? now : row.deliveredAt,
            updatedAt: now,
        }).where(eq(restoDeliveryDispatch.id, row.id));
        if (from === to) return [];

        const [location]: RestoLocationRow[] = await tx.select().from(restoLocations).where(eq(restoLocations.id, row.locationId)).limit(1);
        const context: CommandContext = {
            actor: { type: 'system' },
            vertical: RESTO_VERTICAL,
            businessId: row.accountId,
            locationId: row.locationId,
            correlationId,
            causationId: null,
            now,
        };
        const events: DomainEventEnvelope[] = [buildEvent(deliveryStatusChangedV1, context, { aggregateId: row.id, payload: { orderId: order.id, from, to } })];
        if (to === 'delivered') {
            // Entregado cierra el ciclo: si además está pagado, no queda nada por hacer.
            let current = order;
            if (canTransition(current.status as RestoOrderStatus, 'served')) {
                const served = await transitionOrderRow(tx, context, location, current, 'served', orderServedV1);
                current = served.updated;
                events.push(served.event);
            }
            if (current.paidAt && canTransition(current.status as RestoOrderStatus, 'closed')) {
                events.push((await transitionOrderRow(tx, context, location, current, 'closed', orderClosedV1)).event);
            }
        }
        await writeOutbox(tx, events);
        return events;
    });
}

/** Pregunta a Uber por la entrega. Cubre el caso en que el webhook no está configurado o no llegó. */
export async function syncDelivery(db: any, gateway: UberDirectGateway, location: RestoLocationRow, orderId: string, correlationId: string): Promise<DomainEventEnvelope[]> {
    const { dispatch } = await loadDispatchOf(db, location, orderId);
    if (!dispatch.deliveryId || TERMINAL.includes(dispatch.status as RestoDeliveryStatus)) return [];
    const account = await requireAccount(db, location.accountId);
    const delivery = await withUberDirect(db, gateway, account, (auth) => gateway.getDelivery(auth, dispatch.deliveryId as string));
    return applyProviderDelivery(db, dispatch.id, delivery, correlationId);
}

/**
 * Respaldo del webhook: mientras el cliente mira su seguimiento, relee en Uber un reparto en curso
 * sin novedades hace un minuto. El UPDATE reserva el turno, así muchas consultas piden una sola lectura.
 */
export async function refreshStaleDelivery(db: any, gateway: UberDirectGateway, trackingToken: string, correlationId: string): Promise<DomainEventEnvelope[]> {
    const [claimed] = await db.update(restoDeliveryDispatch).set({ updatedAt: sql`now()` })
        .where(and(
            isNotNull(restoDeliveryDispatch.deliveryId),
            notInArray(restoDeliveryDispatch.status, [...TERMINAL]),
            lt(restoDeliveryDispatch.updatedAt, sql`now() - interval '1 minute'`),
            inArray(restoDeliveryDispatch.orderId, db.select({ id: restoOrders.id }).from(restoOrders).where(eq(restoOrders.trackingToken, trackingToken))),
        ))
        .returning({ orderId: restoDeliveryDispatch.orderId, locationId: restoDeliveryDispatch.locationId });
    if (!claimed) return [];
    const [location]: RestoLocationRow[] = await db.select().from(restoLocations).where(eq(restoLocations.id, claimed.locationId)).limit(1);
    return location ? syncDelivery(db, gateway, location, claimed.orderId, correlationId) : [];
}

/** Cancela en Uber y relee el resultado: puede cobrar la cancelación y puede llegar tarde. */
export async function cancelDelivery(
    db: any,
    gateway: UberDirectGateway,
    actor: RestoActor,
    location: RestoLocationRow,
    orderId: string,
    correlationId: string,
): Promise<DomainEventEnvelope[]> {
    requirePermission(actor, 'orders:cancel');
    const { dispatch } = await loadDispatchOf(db, location, orderId);
    if (dispatch.status === 'requesting') {
        throw new DomainError('conflict', 'Uber Direct aún no confirma este reparto. Reintenta la solicitud antes de cancelarlo.', { reason: 'delivery_unconfirmed' });
    }
    if (!dispatch.deliveryId || TERMINAL.includes(dispatch.status as RestoDeliveryStatus)) return [];
    const account = await requireAccount(db, location.accountId);
    try {
        const delivery = await withUberDirect(db, gateway, account, async (auth) => {
            await gateway.cancelDelivery(auth, dispatch.deliveryId as string);
            return gateway.getDelivery(auth, dispatch.deliveryId as string);
        });
        return await applyProviderDelivery(db, dispatch.id, delivery, correlationId);
    } catch (error) {
        if (error instanceof UberDirectError && error.status >= 400 && error.status < 500 && error.status !== 401) {
            console.error('[resto] Uber Direct rechazó una cancelación', dispatch.id, error.code, error.message);
            throw new DomainError('conflict', 'Uber Direct ya no permite cancelar este reparto.', { reason: 'cancel_rejected' });
        }
        throw explain(error, 'cancelar el reparto');
    }
}

export async function deliveryOrderView(db: any, orderId: string): Promise<OrderDto> {
    const [order]: OrderRow[] = await db.select().from(restoOrders).where(eq(restoOrders.id, orderId)).limit(1);
    return orderView(db, order);
}

/** Aviso de Uber (firma ya verificada): vuelve a leer la entrega con la cuenta del negocio. */
export async function handleUberDirectNotification(
    db: any,
    gateway: UberDirectGateway,
    account: UberDirectAccount,
    notification: UberDirectNotification,
    correlationId: string,
): Promise<DomainEventEnvelope[]> {
    const mine = eq(restoDeliveryDispatch.accountId, account.accountId);
    let [row]: DispatchRow[] = await db.select().from(restoDeliveryDispatch)
        .where(and(mine, eq(restoDeliveryDispatch.deliveryId, notification.deliveryId))).limit(1);
    const dispatchId = notification.externalId?.split(':')[0];
    if (!row && dispatchId && /^[0-9a-f-]{36}$/i.test(dispatchId)) {
        // La respuesta a la solicitud se perdió, pero la entrega existe: se adopta.
        [row] = await db.select().from(restoDeliveryDispatch)
            .where(and(mine, eq(restoDeliveryDispatch.id, dispatchId), inArray(restoDeliveryDispatch.status, ['requesting']))).limit(1);
    }
    if (!row) return [];
    const delivery = await withUberDirect(db, gateway, account, (auth) => gateway.getDelivery(auth, notification.deliveryId));
    return applyProviderDelivery(db, row.id, delivery, correlationId);
}

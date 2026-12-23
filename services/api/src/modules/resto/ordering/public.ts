import { formatMoney, type CurrencyCode } from '@simple/utils';
import { and, eq, inArray, sql } from 'drizzle-orm';
import {
    restoCategories,
    restoLocations,
    restoOffers,
    restoOrderItems,
    restoOrders,
    restoProductAvailability,
    restoProducts,
    restoTables,
    type RestoDeliveryStatus,
    type RestoOrderSource,
    type RestoSchedule,
} from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { takePortions, unitsByProduct } from '../catalog/portions.js';
import { activePriceRules, effectivePrice } from '../catalog/price-rules.js';
import { loadModifierGroups } from '../catalog/service.js';
import { scheduleActive } from '../shared/schedule.js';
import { buildLocationMenu, type PublicMenuDto } from '../public/service.js';
import type { MenuLanguage } from '../shared/diet.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { RESTO_VERTICAL } from '../tenant/service.js';
import { orderAcceptedV1, orderPlacedV1 } from './events.js';
import { computeTotals, MAX_ORDER_TOTAL_MINOR, priceLine, type PricedLine } from './pricing.js';
import type { PlaceTableOrderInput } from './schemas.js';
import { pendingLinksFor } from '../settlement/ledger.js';
import { newPublicToken, toOrderItemDto, type OrderItemDto, type RestoOrderChannel } from './service.js';
import { loadDispatches, type DispatchRow } from '../delivery/store.js';
import { receiptsOfOrder } from '../fiscal/public.js';
import { guestCanPay } from '../guest/bill.js';
import { couponReason, findCustomerId, redeemCoupon, resolveCoupon } from '../customers/benefits.js';
import { publicLoyalty, type PublicLoyaltyDto } from '../customers/loyalty.js';
import { publicFeedback, type PublicFeedbackDto } from '../customers/feedback.js';

type LocationRow = typeof restoLocations.$inferSelect;
type TableRow = typeof restoTables.$inferSelect;
type OrderRow = typeof restoOrders.$inferSelect;

/** Pedidos sin tomar por mesa antes de pedir ayuda al personal (freno a abusos). */
export const MAX_PENDING_ORDERS_PER_TABLE = 5;

export const PUBLIC_TOKEN_RE = /^[A-Za-z0-9_-]{16,40}$/;

const tableNotFound = () => new DomainError('not_found', 'Este código QR no está activo. Pide ayuda al personal.');

/**
 * Una mesa acepta pedidos si el local está activo, tiene los módulos de carta y
 * pedidos liberados y el dueño activó "Atención en mesa". Si algo falta, 404:
 * no se revela si el QR existió.
 */
export async function resolveOrderingTable(
    dbOrTx: any,
    token: string,
    options: { forUpdate?: boolean } = {},
): Promise<{ table: TableRow; location: LocationRow }> {
    if (!PUBLIC_TOKEN_RE.test(token)) throw tableNotFound();
    const [table] = await dbOrTx.select().from(restoTables)
        .where(and(eq(restoTables.publicToken, token), eq(restoTables.status, 'active')))
        .limit(1);
    if (!table) throw tableNotFound();
    let query = dbOrTx.select().from(restoLocations).where(eq(restoLocations.id, table.locationId)).limit(1);
    // El local se bloquea para numerar pedidos de forma correlativa sin choques.
    if (options.forUpdate) query = query.for('update');
    const [location] = await query;
    if (!location || location.status !== 'active') throw tableNotFound();
    const settings = parseLocationSettings(location.settings);
    if (!settings.capabilities.hasTables
        || !isRestoFeatureEnabled(settings, 'ordering')
        || !isRestoFeatureEnabled(settings, 'catalog')) {
        throw tableNotFound();
    }
    return { table, location };
}

export type PublicTableDto = {
    table: { name: string; zone: string | null };
    /** Se puede llamar al garzón o pedir la cuenta desde aquí. */
    calls: boolean;
    menu: PublicMenuDto;
};

export async function getPublicTable(db: any, token: string): Promise<PublicTableDto> {
    const { table, location } = await resolveOrderingTable(db, token);
    return { table: { name: table.name, zone: table.zone }, calls: parseLocationSettings(location.settings).tableCalls, menu: await buildLocationMenu(db, location) };
}

export type PublicOrderDto = {
    trackingToken: string;
    number: number;
    status: OrderRow['status'];
    channel: RestoOrderChannel;
    tableName: string | null;
    location: { name: string; slug: string };
    customerName: string | null;
    note: string | null;
    /** Hora elegida para retirar; null = lo antes posible. */
    scheduledFor: string | null;
    /** La mesa puede llamar al garzón desde el seguimiento. */
    calls: boolean;
    languages: MenuLanguage[];
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    deliveryFeeMinor: number;
    discountMinor: number;
    totalMinor: number;
    /** Lo que ya se pagó, si la cuenta se está dividiendo. */
    paidMinor: number;
    placedAt: string;
    /** null si el local no cobra con SimpleResto. */
    payment: PublicOrderPaymentDto | null;
    /** Solo en pedidos con despacho. */
    delivery: PublicDeliveryDto | null;
    /** Boletas emitidas por los cobros de este pedido. */
    receipts: Array<{ token: string; folio: number; kind: 'receipt' | 'credit_note' }>;
    items: OrderItemDto[];
    /** null si el local no tiene programa de fidelidad. */
    loyalty: PublicLoyaltyDto | null;
    feedback: PublicFeedbackDto | null;
};

/** Lo que ve el cliente del reparto: ni el costo de Uber ni el teléfono del repartidor. */
export type PublicDeliveryDto = {
    status: RestoDeliveryStatus;
    address: string;
    trackingUrl: string | null;
    courierName: string | null;
    dropoffEta: string | null;
};

/** `checkoutUrl` existe solo si el equipo creó un enlace para esta cuenta y sigue vigente. */
export type PublicOrderPaymentDto = {
    status: 'unpaid' | 'paid';
    checkoutUrl: string | null;
    /** Lo que cobra el enlace, con propina: puede ser la cuenta completa de la mesa o una parte. */
    checkoutAmountMinor: number | null;
    /** El cliente puede pagar él mismo su cuenta o su parte. */
    canPayOnline: boolean;
};

async function publicPayment(db: any, order: OrderRow, location: LocationRow): Promise<PublicOrderPaymentDto | null> {
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) return null;
    if (order.paidAt) return { status: 'paid', checkoutUrl: null, checkoutAmountMinor: null, canPayOnline: false };
    const canPayOnline = await guestCanPay(db, order, location);
    const now = Date.now();
    const link = (await pendingLinksFor(db, [order.id])).find((item) => item.guestKey === null && item.checkoutUrl && item.expiresAt && item.expiresAt.getTime() > now);
    return { status: 'unpaid', checkoutUrl: link?.checkoutUrl ?? null, checkoutAmountMinor: link ? link.amountMinor + link.tipMinor : null, canPayOnline };
}

function toPublicDeliveryDto(row: DispatchRow): PublicDeliveryDto {
    const { street, unit, city } = row.address;
    return {
        status: row.status as RestoDeliveryStatus,
        address: [street, unit, city].filter(Boolean).join(', '),
        trackingUrl: row.trackingUrl,
        courierName: row.courier?.name ?? null,
        dropoffEta: row.dropoffEta?.toISOString() ?? null,
    };
}

function toPublicOrderDto(
    order: OrderRow,
    items: Array<typeof restoOrderItems.$inferSelect>,
    location: LocationRow,
    payment: PublicOrderPaymentDto | null,
    dispatch: DispatchRow | null,
    receipts: PublicOrderDto['receipts'],
    after: Pick<PublicOrderDto, 'loyalty' | 'feedback'>,
): PublicOrderDto {
    const settings = parseLocationSettings(location.settings);
    return {
        trackingToken: order.trackingToken,
        number: order.number,
        status: order.status,
        channel: order.channel as RestoOrderChannel,
        tableName: order.tableName,
        location: { name: location.name, slug: location.slug },
        customerName: order.customerName,
        note: order.note,
        scheduledFor: order.scheduledFor?.toISOString() ?? null,
        calls: Boolean(order.tableId) && settings.tableCalls,
        languages: settings.menuLanguages,
        currency: order.currency,
        pricesIncludeTax: order.pricesIncludeTax,
        subtotalMinor: order.subtotalMinor,
        taxMinor: order.taxMinor,
        deliveryFeeMinor: order.deliveryFeeMinor,
        discountMinor: order.discountMinor,
        totalMinor: order.totalMinor,
        paidMinor: order.paidMinor,
        placedAt: order.placedAt.toISOString(),
        payment,
        delivery: dispatch ? toPublicDeliveryDto(dispatch) : null,
        receipts,
        items: items.map(toOrderItemDto),
        ...after,
    };
}

/**
 * Seguimiento del pedido por el cliente, con el token que recibió al pedir.
 * No entrega el token de la mesa: si el QR se renovó, quien pidió con el anterior
 * no debe poder obtener el nuevo desde aquí.
 */
export async function getPublicOrder(db: any, trackingToken: string): Promise<PublicOrderDto> {
    const notFound = () => new DomainError('not_found', 'No encontramos este pedido.');
    if (!PUBLIC_TOKEN_RE.test(trackingToken)) throw notFound();
    const [order] = await db.select().from(restoOrders).where(eq(restoOrders.trackingToken, trackingToken)).limit(1);
    if (!order) throw notFound();
    const [location] = await db.select().from(restoLocations).where(eq(restoLocations.id, order.locationId)).limit(1);
    if (!location) throw notFound();
    const items = await db.select().from(restoOrderItems).where(eq(restoOrderItems.orderId, order.id)).orderBy(restoOrderItems.position);
    return publicOrderView(db, order, items, location);
}

export async function publicOrderView(dbOrTx: any, order: OrderRow, items: Array<typeof restoOrderItems.$inferSelect>, location: LocationRow): Promise<PublicOrderDto> {
    const dispatch = order.channel === 'delivery' ? (await loadDispatches(dbOrTx, [order.id])).get(order.id) ?? null : null;
    return toPublicOrderDto(order, items, location, await publicPayment(dbOrTx, order, location), dispatch, order.paidMinor > 0 ? await receiptsOfOrder(dbOrTx, order.id) : [],
        { loyalty: publicLoyalty(order, location), feedback: await publicFeedback(dbOrTx, order, location) });
}

/** Quién pide y por dónde. El reparto llega ya calculado por el servidor. */
type OrderOrigin = {
    channel: RestoOrderChannel;
    source?: RestoOrderSource;
    table: { id: string; name: string } | null;
    customerName: string | null;
    customerPhone?: string | null;
    scheduledFor?: Date | null;
    deliveryFeeMinor: number;
    /** Lo tomó alguien del equipo; sin esto, el cliente. */
    staffUserId?: string;
    /** Sin pantalla de cocina, lo que toma el equipo ya está en preparación. */
    accepted?: boolean;
    course?: number;
    /** Espera a que alguien lo marche. */
    held?: boolean;
};

export type PublicCommandBase = { correlationId: string; causationId: string | null; now?: Date };

/**
 * PlaceTableOrder: el cliente manda productos, opciones y cantidades; el servidor
 * valida contra la carta vigente del local y calcula precios, impuesto y total.
 * Nada que venga del navegador sobre montos se usa.
 */
export async function placeTableOrderCommand(
    tx: any,
    token: string,
    input: PlaceTableOrderInput,
    base: PublicCommandBase,
): Promise<{ value: PublicOrderDto; events: DomainEventEnvelope[] }> {
    const { table, location } = await resolveOrderingTable(tx, token, { forUpdate: true });

    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(restoOrders)
        .where(and(eq(restoOrders.tableId, table.id), eq(restoOrders.status, 'received'), eq(restoOrders.held, false)));
    if (pending >= MAX_PENDING_ORDERS_PER_TABLE) {
        throw new DomainError('conflict', 'Esta mesa tiene varios pedidos sin confirmar. Pide ayuda al personal.');
    }
    const { order, items, events } = await insertOrder(tx, location, input, {
        channel: 'table',
        table: { id: table.id, name: table.name },
        customerName: input.customerName ?? null,
        deliveryFeeMinor: 0,
    }, base);
    return { value: await publicOrderView(tx, order, items, location), events };
}

type OrderInput = { items: PlaceTableOrderInput['items']; note?: string | null; couponCode?: string | null; expectedSubtotalMinor?: number };

/** Valida contra la carta vigente y calcula, sin guardar nada. */
export async function priceOrder(tx: any, location: LocationRow, input: OrderInput, now: Date, options: { deliveryFeeMinor?: number; lockCoupon?: boolean; staff?: boolean } = {}) {
    const settings = parseLocationSettings(location.settings);
    const productIds = [...new Set(input.items.map((item) => item.productId))];
    const products: Array<{ id: string; name: string; amountMinor: number; currency: string; available: boolean | null; categoryId: string | null; stationId: string | null; schedule: RestoSchedule | null }> = await tx.select({
        id: restoProducts.id,
        name: restoProducts.name,
        amountMinor: restoOffers.amountMinor,
        currency: restoOffers.currency,
        available: restoProductAvailability.available,
        categoryId: restoProducts.categoryId,
        stationId: restoCategories.stationId,
        schedule: restoCategories.schedule,
    })
        .from(restoProducts)
        .leftJoin(restoCategories, and(eq(restoCategories.id, restoProducts.categoryId), eq(restoCategories.status, 'active')))
        .innerJoin(restoOffers, and(eq(restoOffers.productId, restoProducts.id), eq(restoOffers.locationId, location.id)))
        .leftJoin(restoProductAvailability, and(
            eq(restoProductAvailability.productId, restoProducts.id),
            eq(restoProductAvailability.locationId, location.id),
        ))
        .where(and(
            inArray(restoProducts.id, productIds),
            eq(restoProducts.accountId, location.accountId),
            eq(restoProducts.status, 'published'),
        ));
    const byId = new Map(products.map((product) => [product.id, product]));

    const missing = productIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
        throw new DomainError('conflict', 'Algunos productos ya no están en la carta. Revisa tu pedido.', { unavailableProductIds: missing });
    }
    const soldOut = products.filter((product) => product.available === false);
    if (soldOut.length > 0) {
        const names = soldOut.map((product) => product.name).join(', ');
        throw new DomainError('conflict', `Se agotó: ${names}. Quítalo de tu pedido para continuar.`, {
            unavailableProductIds: soldOut.map((product) => product.id),
        });
    }
    const offHours = options.staff ? [] : products.filter((product) => !scheduleActive(product.schedule, location.timezone, now));
    if (offHours.length > 0) {
        throw new DomainError('conflict', `A esta hora no se sirve: ${offHours.map((product) => product.name).join(', ')}. Quítalo de tu pedido para continuar.`, {
            unavailableProductIds: offHours.map((product) => product.id),
        });
    }
    if (products.some((product) => product.currency !== location.currency)) {
        throw new DomainError('conflict', 'La carta de este local está en revisión. Pide ayuda al personal.');
    }

    const groups = await loadModifierGroups(tx, productIds, location.id);
    const rules = await activePriceRules(tx, location, now);
    const lines: Array<PricedLine & { productId: string; name: string; quantity: number; note: string | null; stationId: string | null }> = input.items.map((item, itemIndex) => {
        const product = byId.get(item.productId)!;
        const priced = priceLine({
            itemIndex,
            productName: product.name,
            basePriceMinor: effectivePrice(rules, product).amountMinor,
            quantity: item.quantity,
            optionIds: item.optionIds,
            groups: groups.get(item.productId) ?? [],
        });
        return { ...priced, productId: product.id, name: product.name, quantity: item.quantity, note: item.note ?? null, stationId: product.stationId };
    });
    await completeCombos(tx, location, lines);

    const subtotal = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
    if (input.expectedSubtotalMinor !== undefined && subtotal > input.expectedSubtotalMinor) {
        throw new DomainError('conflict', `Cambió el precio: tu pedido ahora suma ${formatMoney({ amountMinor: subtotal, currency: location.currency as CurrencyCode })}. Revísalo y vuelve a enviarlo.`, { reason: 'price_changed', subtotalMinor: subtotal });
    }
    const coupon = input.couponCode ? await resolveCoupon(tx, location, input.couponCode, subtotal, now, { forUpdate: options.lockCoupon }) : null;
    const discountMinor = coupon?.amountMinor ?? 0;
    const totals = computeTotals(subtotal - discountMinor, settings.taxRateBasisPoints, settings.pricesIncludeTax);
    const totalMinor = totals.totalMinor + (options.deliveryFeeMinor ?? 0);
    if (totalMinor > MAX_ORDER_TOTAL_MINOR) {
        throw new DomainError('validation', 'El pedido supera el monto máximo permitido.');
    }
    return { settings, lines, subtotal, coupon, discountMinor, taxMinor: totals.taxMinor, totalMinor, itemCount: lines.reduce((sum, line) => sum + line.quantity, 0) };
}

/** Anota la estación de lo que va dentro de cada combo y revisa que alcancen las porciones contadas. */
async function completeCombos(tx: any, location: LocationRow, lines: Array<PricedLine & { productId: string; quantity: number }>): Promise<void> {
    const units = unitsByProduct(lines);
    const rows: Array<{ id: string; name: string; stationId: string | null; remaining: number | null }> = await tx.select({
        id: restoProducts.id, name: restoProducts.name, stationId: restoCategories.stationId, remaining: restoProductAvailability.remaining,
    }).from(restoProducts)
        .leftJoin(restoCategories, and(eq(restoCategories.id, restoProducts.categoryId), eq(restoCategories.status, 'active')))
        .leftJoin(restoProductAvailability, and(eq(restoProductAvailability.productId, restoProducts.id), eq(restoProductAvailability.locationId, location.id)))
        .where(inArray(restoProducts.id, [...units.keys()]));
    const short = rows.find((row) => row.remaining !== null && row.remaining < units.get(row.id)!);
    if (short) {
        throw new DomainError('conflict', short.remaining ? `Solo ${short.remaining === 1 ? 'queda' : 'quedan'} ${short.remaining} de ${short.name}.` : `Se agotó: ${short.name}. Quítalo de tu pedido para continuar.`, { unavailableProductIds: [short.id] });
    }
    const stations = new Map(rows.map((row) => [row.id, row.stationId]));
    for (const line of lines) for (const modifier of line.modifiers) if (modifier.productId) modifier.stationId = stations.get(modifier.productId) ?? null;
}

/** Valida contra la carta, calcula y guarda. El local debe venir bloqueado para numerar sin choques. */
export async function insertOrder(
    tx: any,
    location: LocationRow,
    input: OrderInput,
    origin: OrderOrigin,
    base: PublicCommandBase,
): Promise<{ order: OrderRow; items: Array<typeof restoOrderItems.$inferSelect>; events: DomainEventEnvelope[] }> {
    const now = base.now ?? new Date();
    const { settings, lines, subtotal, coupon, discountMinor, taxMinor, totalMinor, itemCount } = await priceOrder(tx, location, input, now, { deliveryFeeMinor: origin.deliveryFeeMinor, lockCoupon: true, staff: Boolean(origin.staffUserId) });
    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoOrders.number}) + 1, 1)::int` })
        .from(restoOrders)
        .where(eq(restoOrders.locationId, location.id));
    const [order]: OrderRow[] = await tx.insert(restoOrders).values({
        accountId: location.accountId,
        locationId: location.id,
        tableId: origin.table?.id ?? null,
        tableName: origin.table?.name ?? null,
        number: next,
        channel: origin.channel,
        source: origin.source ?? null,
        status: origin.accepted ? 'preparing' : 'received',
        acceptedAt: origin.accepted ? now : null,
        createdByUserId: origin.staffUserId ?? null,
        course: origin.course ?? 1,
        held: origin.held ?? false,
        trackingToken: newPublicToken(),
        customerName: origin.customerName,
        customerPhone: origin.customerPhone ?? null,
        customerId: origin.customerPhone ? await findCustomerId(tx, location, origin.customerPhone) : null,
        scheduledFor: origin.scheduledFor ?? null,
        note: input.note ?? null,
        currency: location.currency,
        pricesIncludeTax: settings.pricesIncludeTax,
        subtotalMinor: subtotal,
        discountMinor,
        discountReason: coupon ? couponReason(coupon.coupon.code) : null,
        taxMinor,
        deliveryFeeMinor: origin.deliveryFeeMinor,
        totalMinor,
        itemCount,
        placedAt: now,
        updatedAt: now,
    }).returning();
    if (coupon) await redeemCoupon(tx, coupon, order.id, now);
    const items = await tx.insert(restoOrderItems).values(lines.map((line, position) => ({
        orderId: order.id,
        productId: line.productId,
        name: line.name,
        basePriceMinor: line.basePriceMinor,
        unitPriceMinor: line.unitPriceMinor,
        modifiers: line.modifiers,
        quantity: line.quantity,
        note: line.note,
        lineTotalMinor: line.lineTotalMinor,
        stationId: line.stationId,
        position,
    }))).returning();

    const context: CommandContext = {
        actor: origin.staffUserId ? { type: 'user', id: origin.staffUserId } : { type: 'public' },
        vertical: RESTO_VERTICAL,
        businessId: location.accountId,
        locationId: location.id,
        correlationId: base.correlationId,
        causationId: base.causationId,
        now,
    };
    const events: DomainEventEnvelope[] = [buildEvent(orderPlacedV1, context, {
        aggregateId: order.id,
        payload: {
            number: order.number,
            channel: origin.channel,
            tableId: origin.table?.id ?? null,
            itemCount,
            totalMinor: order.totalMinor,
            currency: order.currency,
        },
    })];
    if (origin.accepted) events.push(buildEvent(orderAcceptedV1, context, { aggregateId: order.id, payload: { version: order.version, from: 'received' } }));
    events.push(...await takePortions(tx, context, location.id, lines));
    await writeOutbox(tx, events);
    return { order, items, events };
}


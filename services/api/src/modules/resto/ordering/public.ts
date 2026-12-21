import { and, eq, inArray, sql } from 'drizzle-orm';
import {
    restoLocations,
    restoOffers,
    restoOrderItems,
    restoOrders,
    restoProductAvailability,
    restoProducts,
    restoTables,
} from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import { buildEvent, type CommandContext, type DomainEventEnvelope } from '../../platform/domain/events.js';
import { writeOutbox } from '../../platform/domain/outbox.js';
import { loadModifierGroups } from '../catalog/service.js';
import { buildLocationMenu, type PublicMenuDto } from '../public/service.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { RESTO_VERTICAL } from '../tenant/service.js';
import { orderPlacedV1 } from './events.js';
import { computeTotals, MAX_ORDER_TOTAL_MINOR, priceLine, type PricedLine } from './pricing.js';
import type { PlaceTableOrderInput } from './schemas.js';
import { pendingLinksFor } from '../settlement/ledger.js';
import { newPublicToken, toOrderItemDto, type OrderItemDto } from './service.js';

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
    menu: PublicMenuDto;
};

export async function getPublicTable(db: any, token: string): Promise<PublicTableDto> {
    const { table, location } = await resolveOrderingTable(db, token);
    return { table: { name: table.name, zone: table.zone }, menu: await buildLocationMenu(db, location) };
}

export type PublicOrderDto = {
    trackingToken: string;
    number: number;
    status: OrderRow['status'];
    tableName: string | null;
    location: { name: string; slug: string };
    customerName: string | null;
    note: string | null;
    currency: string;
    pricesIncludeTax: boolean;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    placedAt: string;
    /** null si el local no cobra con SimpleResto. */
    payment: PublicOrderPaymentDto | null;
    items: OrderItemDto[];
};

/** `checkoutUrl` existe solo si el equipo creó un enlace para esta cuenta y sigue vigente. */
export type PublicOrderPaymentDto = {
    status: 'unpaid' | 'paid';
    checkoutUrl: string | null;
    /** Lo que cobra el enlace: puede ser la cuenta completa de la mesa. */
    checkoutAmountMinor: number | null;
};

async function publicPayment(db: any, order: OrderRow, location: LocationRow): Promise<PublicOrderPaymentDto | null> {
    if (!isRestoFeatureEnabled(parseLocationSettings(location.settings), 'settlement')) return null;
    if (order.paidAt) return { status: 'paid', checkoutUrl: null, checkoutAmountMinor: null };
    const now = Date.now();
    const link = (await pendingLinksFor(db, [order.id])).find((item) => item.checkoutUrl && item.expiresAt && item.expiresAt.getTime() > now);
    return { status: 'unpaid', checkoutUrl: link?.checkoutUrl ?? null, checkoutAmountMinor: link?.amountMinor ?? null };
}

function toPublicOrderDto(
    order: OrderRow,
    items: Array<typeof restoOrderItems.$inferSelect>,
    location: LocationRow,
    payment: PublicOrderPaymentDto | null,
): PublicOrderDto {
    return {
        trackingToken: order.trackingToken,
        number: order.number,
        status: order.status,
        tableName: order.tableName,
        location: { name: location.name, slug: location.slug },
        customerName: order.customerName,
        note: order.note,
        currency: order.currency,
        pricesIncludeTax: order.pricesIncludeTax,
        subtotalMinor: order.subtotalMinor,
        taxMinor: order.taxMinor,
        totalMinor: order.totalMinor,
        placedAt: order.placedAt.toISOString(),
        payment,
        items: items.map(toOrderItemDto),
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
    return toPublicOrderDto(order, items, location, await publicPayment(db, order, location));
}

/**
 * PlaceTableOrder: el cliente manda productos, opciones y cantidades; el servidor
 * valida contra la carta vigente del local y calcula precios, impuesto y total.
 * Nada que venga del navegador sobre montos se usa.
 */
export async function placeTableOrderCommand(
    tx: any,
    token: string,
    input: PlaceTableOrderInput,
    base: { correlationId: string; causationId: string | null; now?: Date },
): Promise<{ value: PublicOrderDto; events: DomainEventEnvelope[] }> {
    const { table, location } = await resolveOrderingTable(tx, token, { forUpdate: true });
    const settings = parseLocationSettings(location.settings);

    const [{ pending }] = await tx.select({ pending: sql<number>`count(*)::int` }).from(restoOrders)
        .where(and(eq(restoOrders.tableId, table.id), eq(restoOrders.status, 'received')));
    if (pending >= MAX_PENDING_ORDERS_PER_TABLE) {
        throw new DomainError('conflict', 'Esta mesa tiene varios pedidos sin confirmar. Pide ayuda al personal.');
    }

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    const products: Array<{ id: string; name: string; amountMinor: number; currency: string; available: boolean | null }> = await tx.select({
        id: restoProducts.id,
        name: restoProducts.name,
        amountMinor: restoOffers.amountMinor,
        currency: restoOffers.currency,
        available: restoProductAvailability.available,
    })
        .from(restoProducts)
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
    if (products.some((product) => product.currency !== location.currency)) {
        throw new DomainError('conflict', 'La carta de este local está en revisión. Pide ayuda al personal.');
    }

    const groups = await loadModifierGroups(tx, productIds);
    const lines: Array<PricedLine & { productId: string; name: string; quantity: number; note: string | null }> = input.items.map((item, itemIndex) => {
        const product = byId.get(item.productId)!;
        const priced = priceLine({
            itemIndex,
            productName: product.name,
            basePriceMinor: product.amountMinor,
            quantity: item.quantity,
            optionIds: item.optionIds,
            groups: groups.get(item.productId) ?? [],
        });
        return { ...priced, productId: product.id, name: product.name, quantity: item.quantity, note: item.note ?? null };
    });

    const subtotal = lines.reduce((sum, line) => sum + line.lineTotalMinor, 0);
    const totals = computeTotals(subtotal, settings.taxRateBasisPoints, settings.pricesIncludeTax);
    if (totals.totalMinor > MAX_ORDER_TOTAL_MINOR) {
        throw new DomainError('validation', 'El pedido supera el monto máximo permitido.');
    }
    const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);

    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${restoOrders.number}) + 1, 1)::int` })
        .from(restoOrders)
        .where(eq(restoOrders.locationId, location.id));
    const now = base.now ?? new Date();
    const [order]: OrderRow[] = await tx.insert(restoOrders).values({
        accountId: location.accountId,
        locationId: location.id,
        tableId: table.id,
        tableName: table.name,
        number: next,
        channel: 'table',
        status: 'received',
        trackingToken: newPublicToken(),
        customerName: input.customerName ?? null,
        note: input.note ?? null,
        currency: location.currency,
        pricesIncludeTax: settings.pricesIncludeTax,
        subtotalMinor: totals.subtotalMinor,
        taxMinor: totals.taxMinor,
        totalMinor: totals.totalMinor,
        itemCount,
        placedAt: now,
        updatedAt: now,
    }).returning();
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
        position,
    }))).returning();

    const context: CommandContext = {
        actor: { type: 'public' },
        vertical: RESTO_VERTICAL,
        businessId: location.accountId,
        locationId: location.id,
        correlationId: base.correlationId,
        causationId: base.causationId,
        now,
    };
    const event = buildEvent(orderPlacedV1, context, {
        aggregateId: order.id,
        payload: {
            number: order.number,
            channel: 'table',
            tableId: table.id,
            itemCount,
            totalMinor: order.totalMinor,
            currency: order.currency,
        },
    });
    await writeOutbox(tx, [event]);
    return { value: toPublicOrderDto(order, items, location, await publicPayment(tx, order, location)), events: [event] };
}


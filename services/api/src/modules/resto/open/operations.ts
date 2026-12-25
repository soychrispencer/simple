import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { RESTO_ORDER_STATUSES, restoLocations, restoOrders, type RestoApiScope } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { CommandContext, DomainEventEnvelope } from '../../platform/domain/events.js';
import { runIdempotentCommand } from '../../platform/domain/idempotency.js';
import { setAvailabilityCommand } from '../catalog/service.js';
import { insertOrder } from '../ordering/public.js';
import { placeTableOrderSchema } from '../ordering/schemas.js';
import { acceptOrderCommand, cancelOrderCommand, listOrders, loadOrderForUpdate, markOrderReadyCommand, orderView, serveOrderCommand, type OrderDto } from '../ordering/service.js';
import { buildLocationMenu } from '../public/service.js';
import { getSalesReport, localDate, reportRangeSchema } from '../reports/service.js';
import { isRestoFeatureEnabled, parseLocationSettings, type RestoFlag } from '../shared/flags.js';
import { openingStatus } from '../shared/hours.js';
import { RESTO_VERTICAL } from '../tenant/service.js';
import type { ApiAccess } from './keys.js';

/** Lo que un sistema externo o un asistente puede hacer. La API y MCP ofrecen exactamente esto. */
export type OperationContext = ApiAccess & {
    db: any;
    correlationId: string;
    idempotencyKey: string | null;
    onEvents: (events: DomainEventEnvelope[]) => void;
};
export type Operation = {
    name: string;
    title: string;
    description: string;
    scope: RestoApiScope;
    input: z.ZodObject;
    /** Repetirla con los mismos datos deja todo igual. */
    idempotent: boolean;
    destructive?: boolean;
    run: (ctx: OperationContext, input: any) => Promise<unknown>;
};
const operation = <S extends z.ZodObject>(definition: Omit<Operation, 'input' | 'run'> & { input: S; run: (ctx: OperationContext, input: z.output<S>) => Promise<unknown> }): Operation => definition as unknown as Operation;

function requireFlag(ctx: OperationContext, flag: RestoFlag): void {
    if (!isRestoFeatureEnabled(parseLocationSettings(ctx.location.settings), flag)) throw new DomainError('feature_disabled', 'Este local no tiene activa esa función.');
}

/** Solo lo que sirve afuera: sin versiones internas, sin quién lo atendió. */
function toOrder(order: OrderDto) {
    return {
        id: order.id, number: order.number, status: order.status, channel: order.channel, source: order.source, table: order.table?.name ?? null,
        customerName: order.customerName, customerPhone: order.customerPhone, note: order.note, scheduledFor: order.scheduledFor,
        currency: order.currency, subtotalMinor: order.subtotalMinor, discountMinor: order.discountMinor, deliveryFeeMinor: order.deliveryFeeMinor,
        totalMinor: order.totalMinor, paidMinor: order.paidMinor, dueMinor: order.dueMinor,
        placedAt: order.placedAt, acceptedAt: order.acceptedAt, readyAt: order.readyAt, servedAt: order.servedAt, closedAt: order.closedAt, cancelledAt: order.cancelledAt, cancelReason: order.cancelReason,
        items: order.items.map((item) => ({ name: item.name, quantity: item.quantity, unitPriceMinor: item.unitPriceMinor, lineTotalMinor: item.lineTotalMinor, note: item.note, options: item.modifiers.map((option) => option.option) })),
    };
}

function write<T>(ctx: OperationContext, name: string, request: unknown, execute: (tx: any, context: CommandContext) => Promise<{ value: T; events: DomainEventEnvelope[] }>, actor: CommandContext['actor'] = { type: 'system' }): Promise<T> {
    let events: DomainEventEnvelope[] = [];
    return runIdempotentCommand(ctx.db, { scope: `resto:api:${ctx.key.id}:${name}`, key: ctx.idempotencyKey, request }, async (tx) => {
        const result = await execute(tx, { actor, vertical: RESTO_VERTICAL, businessId: ctx.location.accountId, locationId: ctx.location.id, correlationId: ctx.correlationId, causationId: null, now: new Date() });
        events = result.events;
        return { status: 200, body: result.value };
    }).then((outcome) => {
        ctx.onEvents(events);
        return outcome.body;
    });
}

const orderId = z.string().uuid().describe('id del pedido');
const MONEY = 'Los montos terminan en Minor y van en la unidad mínima de la moneda (en pesos chilenos, pesos enteros).';

export const OPERATIONS: readonly Operation[] = [
    operation({
        name: 'get_location', title: 'Datos del local', scope: 'read', idempotent: true, input: z.object({}),
        description: 'Nombre, dirección, teléfono, moneda, zona horaria y si está abierto ahora.',
        run: async ({ location }) => {
            const { openingHours } = parseLocationSettings(location.settings);
            return { id: location.id, name: location.name, address: location.addressLine, phone: location.phone, currency: location.currency, timezone: location.timezone, openNow: openingHours?.length ? openingStatus(openingHours, location.timezone, new Date()).open : null };
        },
    }),
    operation({
        name: 'get_menu', title: 'Carta', scope: 'read', idempotent: true, input: z.object({}),
        description: `Carta publicada con productos, precios, disponibilidad y opciones. Los id de productos y opciones sirven para crear pedidos. ${MONEY}`,
        run: async (ctx) => {
            requireFlag(ctx, 'catalog');
            const menu = await buildLocationMenu(ctx.db, ctx.location);
            return {
                currency: ctx.location.currency,
                categories: menu.categories.map((category) => ({
                    name: category.name,
                    products: category.products.map((product) => ({
                        id: product.id, name: product.name, description: product.description, priceMinor: product.price.amountMinor, available: product.available, allergens: product.allergens, diets: product.diets,
                        optionGroups: product.modifierGroups.map((group) => ({ name: group.name, min: group.minSelect, max: group.maxSelect, options: group.options.map((option) => ({ id: option.id, name: option.name, priceDeltaMinor: option.priceDeltaMinor })) })),
                    })),
                })),
            };
        },
    }),
    operation({
        name: 'list_orders', title: 'Pedidos', scope: 'read', idempotent: true,
        description: `Pedidos abiertos y los terminados en las últimas 12 horas, del más nuevo al más antiguo. ${MONEY}`,
        input: z.object({ status: z.enum(RESTO_ORDER_STATUSES).optional().describe('Filtra por estado: received (nuevo), preparing, ready, served, closed o cancelled') }),
        run: async (ctx, { status }) => {
            requireFlag(ctx, 'ordering');
            return { orders: (await listOrders(ctx.db, ctx.location)).filter((order) => !status || order.status === status).map(toOrder) };
        },
    }),
    operation({
        name: 'get_order', title: 'Un pedido', scope: 'read', idempotent: true, description: `Detalle y estado de un pedido, de cualquier fecha. ${MONEY}`, input: z.object({ orderId }),
        run: async (ctx, input) => {
            requireFlag(ctx, 'ordering');
            const [row] = await ctx.db.select().from(restoOrders).where(and(eq(restoOrders.id, input.orderId), eq(restoOrders.locationId, ctx.location.id))).limit(1);
            if (!row) throw new DomainError('not_found', 'No encontramos ese pedido.');
            return toOrder(await orderView(ctx.db, row));
        },
    }),
    operation({
        name: 'create_order', title: 'Crear pedido', scope: 'orders', idempotent: false,
        description: 'Crea un pedido para llevar o para comer en el local. Llega a la pantalla del equipo como nuevo y se paga en el local. SimpleResto calcula precios y total con la carta. Antes de usarla, confirma con la persona los productos y las opciones.',
        input: placeTableOrderSchema.omit({ couponCode: true }).extend({ channel: z.enum(['takeaway', 'counter']).default('takeaway').describe('takeaway: para llevar; counter: para comer en el local') }),
        run: (ctx, input) => {
            requireFlag(ctx, 'ordering');
            requireFlag(ctx, 'catalog');
            // `public`: es un pedido de un cliente y al equipo le llega el aviso de siempre.
            return write(ctx, 'create_order', input, async (tx, context) => {
                const [location] = await tx.select().from(restoLocations).where(eq(restoLocations.id, ctx.location.id)).limit(1).for('update');
                const { order, events } = await insertOrder(tx, location, input, {
                    channel: input.channel, source: 'api', table: null, customerName: input.customerName, deliveryFeeMinor: 0, accepted: false,
                }, { correlationId: context.correlationId, causationId: null, now: context.now });
                return { value: toOrder(await orderView(tx, order)), events };
            }, { type: 'public' });
        },
    }),
    operation({
        name: 'update_order', title: 'Avanzar o anular un pedido', scope: 'orders', idempotent: true, destructive: true,
        description: 'Cambia el estado de un pedido: accept (la cocina lo toma), ready (listo), serve (entregado) o cancel (anulado, no se puede deshacer; requiere motivo).',
        input: z.object({ orderId, action: z.enum(['accept', 'ready', 'serve', 'cancel']), reason: z.string().trim().max(200).optional().describe('Motivo, solo para cancel') }),
        run: (ctx, input) => {
            requireFlag(ctx, 'ordering');
            if (input.action === 'cancel' && !input.reason) throw new DomainError('validation', 'Indica el motivo para anular.', { fieldErrors: { reason: 'Indica el motivo.' } });
            return write(ctx, 'update_order', input, async (tx, context) => {
                const row = await loadOrderForUpdate(tx, ctx.location, input.orderId);
                const args = [tx, ctx.actor, context, ctx.location, row.id] as const;
                const version = { expectedVersion: row.version };
                const result = input.action === 'cancel' ? await cancelOrderCommand(...args, { ...version, reason: input.reason as string })
                    : await { accept: acceptOrderCommand, ready: markOrderReadyCommand, serve: serveOrderCommand }[input.action](...args, version);
                return { value: toOrder(result.value), events: result.events };
            });
        },
    }),
    operation({
        name: 'set_product_availability', title: 'Disponibilidad de un producto', scope: 'catalog', idempotent: true,
        description: 'Marca un producto como agotado o disponible en este local. Se refleja al instante en la carta.',
        input: z.object({ productId: z.string().uuid().describe('id del producto, de get_menu'), available: z.boolean() }),
        run: (ctx, input) => {
            requireFlag(ctx, 'catalog');
            return write(ctx, 'set_product_availability', input, async (tx, context) => {
                const { value, events } = await setAvailabilityCommand(tx, ctx.actor, context, ctx.location, input.productId, { available: input.available, remaining: null });
                return { value: { id: value.id, name: value.name, available: input.available }, events };
            });
        },
    }),
    operation({
        name: 'get_sales', title: 'Ventas', scope: 'sales', idempotent: true,
        description: `Ventas cobradas entre dos fechas del local, inclusive: total, medios de pago, productos más vendidos y comparación con el período anterior. Sin fechas, hoy. ${MONEY}`,
        input: z.object({ from: z.string().optional().describe('Fecha YYYY-MM-DD'), to: z.string().optional().describe('Fecha YYYY-MM-DD') }),
        run: async (ctx, input) => {
            requireFlag(ctx, 'settlement');
            const today = localDate(ctx.location.timezone);
            const range = reportRangeSchema.safeParse({ from: input.from ?? input.to ?? today, to: input.to ?? today });
            if (!range.success) throw new DomainError('validation', range.error.issues[0].message);
            return getSalesReport(ctx.db, ctx.actor, ctx.location, range.data);
        },
    }),
];

export async function runOperation(ctx: OperationContext, definition: Operation, raw: unknown): Promise<unknown> {
    if (!ctx.key.scopes.includes(definition.scope)) throw new DomainError('forbidden', 'Esta llave no tiene permiso para eso. Crea otra en Ajustes con ese acceso.');
    const parsed = definition.input.safeParse(raw ?? {});
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new DomainError('validation', `${issue.path.join('.') || 'datos'}: ${issue.message}`);
    }
    return definition.run(ctx, parsed.data);
}

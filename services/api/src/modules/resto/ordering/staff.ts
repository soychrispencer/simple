import { and, eq } from 'drizzle-orm';
import { restoTables } from '../../../db/schema/resto.js';
import { DomainError } from '../../platform/domain/errors.js';
import type { CommandContext, DomainEventEnvelope } from '../../platform/domain/events.js';
import { isRestoFeatureEnabled, parseLocationSettings } from '../shared/flags.js';
import { requirePermission, type RestoActor, type RestoLocationRow } from '../tenant/service.js';
import { insertOrder } from './public.js';
import type { PlaceStaffOrderInput } from './schemas.js';
import { orderView, type OrderDto } from './service.js';

/**
 * PlaceStaffOrder: venta en mostrador o pedido que toma un garzón. Precios y total
 * salen de la misma función que usa el cliente. El local viene bloqueado.
 */
export async function placeStaffOrderCommand(
    tx: any,
    actor: RestoActor,
    context: CommandContext,
    location: RestoLocationRow,
    input: PlaceStaffOrderInput,
): Promise<{ value: OrderDto; events: DomainEventEnvelope[] }> {
    requirePermission(actor, 'orders:write');
    const settings = parseLocationSettings(location.settings);
    if (!isRestoFeatureEnabled(settings, 'pos') || !isRestoFeatureEnabled(settings, 'catalog')) {
        throw new DomainError('feature_disabled', 'La venta en el local aún no está disponible.');
    }
    let table: { id: string; name: string } | null = null;
    if (input.tableId) {
        const [row] = await tx.select({ id: restoTables.id, name: restoTables.name }).from(restoTables)
            .where(and(eq(restoTables.id, input.tableId), eq(restoTables.locationId, location.id), eq(restoTables.status, 'active')))
            .limit(1)
            .for('update');
        if (!row) throw new DomainError('not_found', 'No encontramos esa mesa.');
        table = row;
    }
    // Con pantalla de cocina el pedido entra como nuevo y ella lo toma; sin pantalla, quien vende ya lo tomó.
    const cooksOnScreen = settings.capabilities.hasKitchen && isRestoFeatureEnabled(settings, 'kitchen');
    const courses = [...new Set(input.courses ?? [1])].sort();
    const events: DomainEventEnvelope[] = [];
    let first: OrderDto | null = null;
    // Cada tiempo es un pedido: el primero sale ya y los demás esperan a que los marchen.
    for (const [index, course] of courses.entries()) {
        const items = input.courses ? input.items.filter((_, line) => input.courses![line] === course) : input.items;
        const placed = await insertOrder(tx, location, { items, note: input.note, couponCode: index === 0 ? input.couponCode : null, expectedSubtotalMinor: courses.length === 1 ? input.expectedSubtotalMinor : undefined }, {
            channel: input.channel,
            table,
            customerName: input.customerName,
            deliveryFeeMinor: 0,
            staffUserId: actor.userId,
            accepted: !cooksOnScreen && index === 0,
            course,
            held: index > 0,
        }, { correlationId: context.correlationId, causationId: context.causationId ?? null, now: context.now });
        events.push(...placed.events);
        first ??= await orderView(tx, placed.order);
    }
    return { value: first!, events };
}

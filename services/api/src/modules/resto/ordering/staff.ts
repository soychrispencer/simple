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
    const { order, events } = await insertOrder(tx, location, input, {
        channel: input.channel,
        table,
        customerName: input.customerName,
        deliveryFeeMinor: 0,
        staffUserId: actor.userId,
        accepted: !cooksOnScreen,
    }, { correlationId: context.correlationId, causationId: context.causationId ?? null, now: context.now });
    return { value: await orderView(tx, order), events };
}

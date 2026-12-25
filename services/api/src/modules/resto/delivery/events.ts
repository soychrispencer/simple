import { z } from 'zod';
import { RESTO_DELIVERY_STATUSES } from '../../../db/schema/resto.js';
import { defineEvent } from '../../platform/domain/events.js';

/** Cambió el estado del reparto. El agregado es el despacho, no el pedido. */
export const deliveryStatusChangedV1 = defineEvent('delivery.status_changed', 1, 'delivery', z.object({
    orderId: z.string(),
    from: z.enum(RESTO_DELIVERY_STATUSES),
    to: z.enum(RESTO_DELIVERY_STATUSES),
}));

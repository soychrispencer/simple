import { eq, inArray } from 'drizzle-orm';
import {
    restoDeliveryDispatch,
    restoLocations,
    type RestoDeliveryAddress,
    type RestoDeliveryCourier,
    type RestoDeliveryStatus,
} from '../../../db/schema/resto.js';
import { isRestoFeatureEnabled, parseLocationSettings, type RestoLocationSettings } from '../shared/flags.js';
import { getUberDirectAccount } from './account.js';

export type DispatchRow = typeof restoDeliveryDispatch.$inferSelect;
type LocationRow = typeof restoLocations.$inferSelect;

/** Con un repartidor en camino o una solicitud sin confirmar. */
export const ACTIVE_DELIVERY_STATUSES: readonly RestoDeliveryStatus[] = ['requesting', 'pending', 'pickup', 'pickup_complete', 'dropoff'];

export type DeliveryDto = {
    id: string;
    status: RestoDeliveryStatus;
    recipientName: string;
    recipientPhone: string;
    address: RestoDeliveryAddress;
    notes: string | null;
    /** Lo que se le cobra al cliente. */
    feeMinor: number;
    /** Lo que cobra Uber al restaurante. */
    providerFeeMinor: number;
    etaMinutes: number | null;
    dropoffEta: string | null;
    trackingUrl: string | null;
    courier: RestoDeliveryCourier | null;
    /** true si la entrega es de prueba: no hay repartidor real. */
    test: boolean;
    lastError: string | null;
    requestedAt: string | null;
    deliveredAt: string | null;
};

export function toDeliveryDto(row: DispatchRow): DeliveryDto {
    return {
        id: row.id,
        status: row.status as RestoDeliveryStatus,
        recipientName: row.recipientName,
        recipientPhone: row.recipientPhone,
        address: row.address,
        notes: row.notes,
        feeMinor: row.feeMinor,
        providerFeeMinor: row.providerFeeMinor,
        etaMinutes: row.etaMinutes,
        dropoffEta: row.dropoffEta?.toISOString() ?? null,
        trackingUrl: row.trackingUrl,
        courier: row.courier,
        test: row.liveMode === false,
        lastError: row.lastError,
        requestedAt: row.requestedAt?.toISOString() ?? null,
        deliveredAt: row.deliveredAt?.toISOString() ?? null,
    };
}

export async function loadDispatches(dbOrTx: any, orderIds: string[]): Promise<Map<string, DispatchRow>> {
    if (orderIds.length === 0) return new Map();
    const rows: DispatchRow[] = await dbOrTx.select().from(restoDeliveryDispatch).where(inArray(restoDeliveryDispatch.orderId, orderIds));
    return new Map(rows.map((row) => [row.orderId as string, row]));
}

/** Orden de bloqueo: el pedido ya debe estar bloqueado por quien llama. */
export async function lockDispatchOf(tx: any, orderId: string): Promise<DispatchRow | null> {
    const [row] = await tx.select().from(restoDeliveryDispatch).where(eq(restoDeliveryDispatch.orderId, orderId)).limit(1).for('update');
    return row ?? null;
}

export type DeliverySetup = { settings: RestoLocationSettings; pickup: NonNullable<RestoLocationSettings['deliveryPickup']> };

/** El local recibe pedidos con despacho: módulos liberados, delivery encendido, punto de retiro y Uber conectado. */
export async function resolveDeliverySetup(dbOrTx: any, location: LocationRow): Promise<DeliverySetup | null> {
    const settings = parseLocationSettings(location.settings);
    if (!settings.capabilities.hasDelivery || !settings.deliveryPickup) return null;
    if (!isRestoFeatureEnabled(settings, 'delivery') || !isRestoFeatureEnabled(settings, 'ordering')) return null;
    if (!await getUberDirectAccount(dbOrTx, location.accountId)) return null;
    return { settings, pickup: settings.deliveryPickup };
}

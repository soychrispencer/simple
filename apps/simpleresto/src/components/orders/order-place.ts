import type { RestoDelivery, RestoDeliveryStatus, RestoOrder, RestoOrderChannel, RestoOrderSource } from '@/lib/resto-api';

export const CHANNEL_LABEL: Record<RestoOrderChannel, string> = { table: 'En mesa', counter: 'En el local', takeaway: 'Para llevar', delivery: 'Delivery' };
/** De dónde llegó, cuando conviene saberlo. */
export const SOURCE_LABEL: Record<RestoOrderSource, string> = { kiosk: 'Tótem', uber_eats: 'Uber Eats', rappi: 'Rappi', api: 'Integración' };

/** Dónde va el pedido: su mesa, el mostrador o a domicilio. */
export function orderPlace(order: RestoOrder): string {
    return order.table?.name ?? (order.channel === 'table' ? 'Sin mesa' : CHANNEL_LABEL[order.channel]);
}

export function addressLabel({ address }: RestoDelivery): string {
    return [address.street, address.unit, address.city].filter(Boolean).join(', ');
}

/** Hay un repartidor pedido y aún no termina. */
export const ACTIVE_DELIVERY: readonly RestoDeliveryStatus[] = ['pending', 'pickup', 'pickup_complete', 'dropoff'];
/** El pedido ya salió del local. */
export const isOnTheWay = (order: RestoOrder) => order.delivery?.status === 'pickup_complete' || order.delivery?.status === 'dropoff';
/** Falta pedir repartidor, o el anterior no llegó a entregar. */
export const needsCourier = (delivery: RestoDelivery) => !ACTIVE_DELIVERY.includes(delivery.status) && delivery.status !== 'delivered';

export const DELIVERY_STATUS: Record<RestoDeliveryStatus, { label: string; tone: string; step: number }> = {
    waiting: { label: 'Sin repartidor', tone: 'accent', step: 0 },
    requesting: { label: 'Sin confirmar', tone: 'danger', step: 0 },
    pending: { label: 'Buscando repartidor', tone: 'info', step: 1 },
    pickup: { label: 'Repartidor en camino al local', tone: 'info', step: 2 },
    pickup_complete: { label: 'En camino al cliente', tone: 'info', step: 3 },
    dropoff: { label: 'En camino al cliente', tone: 'info', step: 3 },
    delivered: { label: 'Entregado', tone: 'success', step: 4 },
    canceled: { label: 'Reparto cancelado', tone: 'danger', step: 0 },
    returned: { label: 'Devuelto al local', tone: 'danger', step: 0 },
};

/** Tiempo del servicio en una mesa. */
export const courseLabel = (course: number) => `${course}.º tiempo`;

type Course = Pick<RestoOrder, 'id' | 'held' | 'course' | 'table' | 'status'>;
/** Tiempo que toca marchar: su mesa ya recibió todo lo anterior. */
export function isNextCourse(order: Course, orders: readonly Course[]): boolean {
    return order.held && !orders.some((other) => other.id !== order.id && other.table?.id === order.table?.id && other.course < order.course
        && (other.held || other.status === 'received' || other.status === 'preparing' || other.status === 'ready'));
}

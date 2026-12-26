import type { PanelNotification } from '@simple/marketplace-header';
import { fetchOrganizerSales } from './tickets-api';
import { fetchRefundRequests } from './tickets-panel-api';

/** Lo que espera respuesta de quien organiza: transferencias por confirmar y devoluciones por resolver. */
export async function fetchTicketsNotifications(): Promise<PanelNotification[]> {
    // Quien no tiene permiso para ver una parte recibe solo la otra.
    const [sales, refunds] = await Promise.all([
        fetchOrganizerSales({ status: 'pending', limit: 20 }).then((res) => res.orders, () => []),
        fetchRefundRequests().catch(() => []),
    ]);
    return [
        ...sales.filter((order) => order.paymentMethod === 'bank_transfer').map((order) => ({
            id: `transfer-${order.publicId}`,
            type: 'activity' as const,
            title: `Confirma la transferencia de ${order.buyerName}`,
            time: order.createdAt,
            href: '/panel/ventas',
            createdAt: Date.parse(order.createdAt),
            categoryLabel: 'Ventas',
        })),
        ...refunds.filter((request) => request.status === 'pending').map((request) => ({
            id: `refund-${request.id}`,
            type: 'activity' as const,
            title: `${request.buyerName} pide una devolución`,
            time: request.createdAt,
            href: '/panel/devoluciones',
            createdAt: Date.parse(request.createdAt),
            categoryLabel: 'Devoluciones',
        })),
    ].sort((a, b) => b.createdAt - a.createdAt);
}

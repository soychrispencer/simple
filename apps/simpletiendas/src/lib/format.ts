import type { TiendaOrderStatus, TiendaPaymentMethod, TiendaProductCondition } from '@simple/types';

const CLP_FORMATTER = new Intl.NumberFormat('es-CL', {
    style: 'currency',
    currency: 'CLP',
    maximumFractionDigits: 0,
});

export function formatClp(amount: number | null | undefined): string {
    return CLP_FORMATTER.format(Math.round(amount ?? 0));
}

export function conditionLabel(condition: TiendaProductCondition | string): string {
    if (condition === 'used') return 'Usado';
    if (condition === 'refurbished') return 'Reacondicionado';
    return 'Nuevo';
}

export function paymentMethodLabel(method: TiendaPaymentMethod | string): string {
    if (method === 'mercadopago') return 'Mercado Pago (directo a la tienda)';
    if (method === 'bank_transfer') return 'Transferencia bancaria';
    if (method === 'cash_on_pickup') return 'Pago al retirar';
    return method;
}

export function orderStatusMeta(status: TiendaOrderStatus | string): {
    label: string;
    tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger';
    stepIndex: number;
} {
    switch (status) {
        case 'pending_payment':
            return { label: 'Pendiente de pago', tone: 'warning', stepIndex: 0 };
        case 'awaiting_transfer_review':
            return { label: 'Comprobante en revisión', tone: 'warning', stepIndex: 1 };
        case 'paid':
            return { label: 'Pagado · Por preparar', tone: 'info', stepIndex: 1 };
        case 'preparing':
            return { label: 'Preparando pedido', tone: 'info', stepIndex: 2 };
        case 'shipped':
            return { label: 'Enviado', tone: 'info', stepIndex: 3 };
        case 'ready_for_pickup':
            return { label: 'Listo para retiro', tone: 'info', stepIndex: 3 };
        case 'delivered':
            return { label: 'Entregado', tone: 'success', stepIndex: 4 };
        case 'cancelled':
            return { label: 'Cancelado', tone: 'danger', stepIndex: -1 };
        case 'refunded':
            return { label: 'Reembolsado', tone: 'neutral', stepIndex: -1 };
        default:
            return { label: status, tone: 'neutral', stepIndex: 0 };
    }
}

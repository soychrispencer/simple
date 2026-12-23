import type { TicketEventStatus, TicketOrderStatus } from '@simple/types';

export function formatClp(amount: number | null | undefined): string {
    if (amount == null || !Number.isFinite(amount)) return '$0';
    return new Intl.NumberFormat('es-CL', {
        style: 'currency',
        currency: 'CLP',
        maximumFractionDigits: 0,
    }).format(amount);
}

export function formatEventDate(iso: string, timezone = 'America/Santiago'): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: timezone || 'America/Santiago',
    }).format(date);
}

export function formatShortDate(iso: string, timezone = 'America/Santiago'): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: timezone || 'America/Santiago',
    }).format(date);
}

export function eventStatusLabel(status: TicketEventStatus): string {
    switch (status) {
        case 'draft': return 'Borrador';
        case 'scheduled': return 'Programado';
        case 'published': return 'Publicado';
        case 'sales_paused': return 'Pausado';
        case 'sold_out': return 'Agotado';
        case 'completed': return 'Finalizado';
        case 'cancelled': return 'Cancelado';
        default: return status;
    }
}

export function orderStatusLabel(status: TicketOrderStatus): string {
    switch (status) {
        case 'pending': return 'Pendiente';
        case 'awaiting_payment': return 'Esperando pago';
        case 'paid': return 'Pagada';
        case 'payment_pending': return 'Pago en proceso';
        case 'payment_review': return 'En revisión';
        case 'refund_pending': return 'Reembolso pendiente';
        case 'failed': return 'Fallida';
        case 'expired': return 'Expirada';
        case 'partially_refunded': return 'Reembolso parcial';
        case 'refunded': return 'Reembolsada';
        case 'cancelled': return 'Cancelada';
        default: return status;
    }
}

export function getOrCreateScannerDeviceId(): string {
    if (typeof window === 'undefined') return 'server';
    const key = 'simpletickets:scanner:device_id';
    let id = window.localStorage.getItem(key);
    if (!id) {
        id = `dev-${Math.random().toString(36).slice(2, 10)}`;
        window.localStorage.setItem(key, id);
    }
    return id;
}

/** "1 entrada", "3 entradas". */
export function plural(count: number, one: string, many = `${one}s`): string {
    return `${count} ${count === 1 ? one : many}`;
}

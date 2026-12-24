export const STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
    no_show: 'No asistió',
};

export const STATUS_COLORS: Record<string, string> = {
    pending: 'var(--agenda-status-pending)',
    confirmed: 'var(--agenda-status-confirmed)',
    completed: 'var(--agenda-status-completed)',
    cancelled: 'var(--agenda-status-cancelled)',
    no_show: 'var(--agenda-status-noshow)',
};

/** Fondo y texto de una cita en el calendario. */
export function statusBlockClass(status: string): string {
    return status === 'confirmed' ? 'agenda-status-block' : `agenda-status-block agenda-status-block--${status}`;
}

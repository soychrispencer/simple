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
const STATUS_BLOCK_CLASSES: Record<string, string> = {
    pending: 'bg-(--agenda-status-pending) text-white',
    confirmed: 'bg-(--agenda-status-confirmed) text-white',
    completed: 'bg-(--agenda-status-completed) text-white',
    cancelled: 'bg-(--agenda-status-cancelled) text-white',
    no_show: 'bg-(--agenda-status-noshow) text-white',
};

export function statusBlockClass(status: string): string {
    return STATUS_BLOCK_CLASSES[status] ?? STATUS_BLOCK_CLASSES.confirmed;
}

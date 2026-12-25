export const STATUS_LABELS: Record<string, string> = {
    pending: 'Pendiente',
    confirmed: 'Confirmada',
    completed: 'Completada',
    cancelled: 'Cancelada',
    no_show: 'No asistió',
};

export const STATUS_TONES: Record<string, 'neutral' | 'accent' | 'danger'> = {
    pending: 'neutral',
    confirmed: 'accent',
    completed: 'neutral',
    cancelled: 'danger',
    no_show: 'neutral',
};


import { apiFetch } from '@simple/utils';

export type AgendaTrialStatus = {
    state: 'available' | 'active' | 'used';
    endsAt: string | null;
    remainingDays: number | null;
    canManage: boolean;
};

export async function fetchAgendaTrialStatus(): Promise<AgendaTrialStatus | null> {
    const { data } = await apiFetch<{ ok: boolean; trial?: AgendaTrialStatus }>('/api/agenda/subscription/trial');
    return data?.ok ? data.trial ?? null : null;
}

export async function activateAgendaTrial(): Promise<{ ok: boolean; error?: string }> {
    const { data } = await apiFetch<{ ok: boolean; error?: string }>('/api/agenda/subscription/trial/activate', {
        method: 'POST',
    });
    return data ?? { ok: false, error: 'No pudimos activar la prueba Pro.' };
}

export async function cancelSubscription(): Promise<{ ok: boolean; error?: string; message?: string }> {
    const { data } = await apiFetch<{ ok: boolean; error?: string; message?: string }>('/api/agenda/subscription/cancel', {
        method: 'POST',
    });
    return data ?? { ok: false, error: 'No pudimos cancelar la suscripción.' };
}

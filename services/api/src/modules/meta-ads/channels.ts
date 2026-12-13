/** Reglas puras para campañas que se publican en uno o varios canales. */

export type AdChannel = 'meta' | 'google';
export type ChannelStats = Partial<Record<AdChannel, { status?: string; review?: string | null; error?: string | null; spendClp?: number; impressions?: number; clicks?: number }>>;

export function normalizeAdChannels(value: unknown): AdChannel[] {
    const list = Array.isArray(value) ? value : [];
    const channels = (['meta', 'google'] as const).filter((channel) => list.includes(channel));
    return channels.length ? channels : ['meta'];
}

/** Con dos canales, mitad y mitad; el resto de la división va a Google (presupuesto total). */
export function splitBudget(channels: AdChannel[], dailyClp: number, days: number): { metaDailyClp: number; googleTotalClp: number } {
    const total = dailyClp * days;
    const metaDailyClp = !channels.includes('meta') ? 0 : channels.includes('google') ? Math.floor(dailyClp / 2) : dailyClp;
    return { metaDailyClp, googleTotalClp: channels.includes('google') ? total - metaDailyClp * days : 0 };
}

export function mapGoogleStatus(snapshot: { approval: string | null; review: string | null; campaignStatus: string | null }): 'in_review' | 'active' | 'paused' | 'rejected' | null {
    if (snapshot.approval === 'DISAPPROVED') return 'rejected';
    if (snapshot.campaignStatus === 'PAUSED') return 'paused';
    if (snapshot.approval === 'APPROVED' || snapshot.approval === 'APPROVED_LIMITED' || snapshot.approval === 'AREA_OF_INTEREST_ONLY') return 'active';
    if (snapshot.review === 'REVIEW_IN_PROGRESS' || snapshot.review === 'UNDER_APPEAL') return 'in_review';
    return null;
}

/** Estado general: basta que un canal esté mostrándose para que la campaña esté activa. */
export function aggregateChannelStatus(statuses: Array<string | undefined>): 'active' | 'in_review' | 'paused' | 'rejected' | 'failed' | null {
    for (const status of ['active', 'in_review', 'paused'] as const) {
        if (statuses.includes(status)) return status;
    }
    // Un canal esperando cuenta no puede dar por perdida la campaña.
    if (statuses.some((status) => status !== 'rejected' && status !== 'failed')) return null;
    return statuses.includes('rejected') ? 'rejected' : 'failed';
}

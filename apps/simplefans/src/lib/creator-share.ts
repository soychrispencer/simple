// Solo se usa desde código de servidor (metadata e imagen para compartir).
const API_BASE = process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';

export type CreatorShareData = {
    handle: string;
    displayName: string;
    headline: string;
    avatarUrl: string | null;
    coverUrl: string | null;
    isAdult: boolean;
    isAi: boolean;
    priceLabel: string | null;
};

function absoluteApiUrl(path: string | null | undefined): string | null {
    if (!path) return null;
    if (/^https?:\/\//i.test(path)) return path;
    return `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
}

function formatUsd(amount: number): string {
    return `US$${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

/** Datos públicos del creador (vista de visitante) para la vista previa al compartir su perfil. */
export async function getCreatorShareData(handle: string): Promise<CreatorShareData | null> {
    try {
        const res = await fetch(`${API_BASE}/api/fans/creators/${encodeURIComponent(handle)}?asFan=1`, {
            next: { revalidate: 300 },
        });
        if (!res.ok) return null;
        const data = await res.json() as {
            creator?: {
                handle: string;
                displayName: string;
                headline?: string | null;
                avatarUrl?: string | null;
                coverUrl?: string | null;
                contentLane?: string;
                isAiProfile?: boolean;
            };
            tiers?: Array<{ priceAmount: number; currency: string; billingPeriodDays?: number }>;
        };
        if (!data.creator) return null;
        // Solo mostramos precio si el plan más barato está en USD (moneda base de la plataforma).
        const usdTiers = (data.tiers ?? []).filter((t) => t.currency === 'USD');
        const cheapest = usdTiers.sort((a, b) => a.priceAmount - b.priceAmount)[0];
        return {
            handle: data.creator.handle,
            displayName: data.creator.displayName,
            headline: data.creator.headline ?? '',
            avatarUrl: absoluteApiUrl(data.creator.avatarUrl),
            coverUrl: absoluteApiUrl(data.creator.coverUrl),
            isAdult: data.creator.contentLane === 'adult_verified',
            isAi: Boolean(data.creator.isAiProfile),
            priceLabel: cheapest ? `desde ${formatUsd(cheapest.priceAmount)}/mes` : null,
        };
    } catch {
        return null;
    }
}

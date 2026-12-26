import { apiFetch } from './api-client.js';
import type { BusinessInsights, InsightPeriod } from './insights.js';

const seen = new Set<string>();

/** Avisa que alguien abrió un aviso o un producto. Una vez por visita a la app: recargar no suma. */
export function trackItemView(app: 'autos' | 'propiedades' | 'tiendas', itemId: string): void {
    const key = `simple:view:${app}:${itemId}`;
    if (seen.has(key)) return;
    seen.add(key);
    try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
    } catch {
        // Sin almacenamiento basta con recordarlo mientras la página está abierta.
    }
    void apiFetch('/api/public/item-view', { method: 'POST', body: JSON.stringify({ app, itemId }), keepalive: true });
}

export type ListingInsightTotals = { visits: number; contacts: number; saved: number; followers: number; contactRate: number };
export type ListingInsights = BusinessInsights<keyof ListingInsightTotals, 'visited' | 'contacted' | 'saved'> & { active: number };

/** Cómo van los avisos de Autos o Propiedades en un período. */
export async function fetchListingInsights(vertical: 'autos' | 'propiedades', period: InsightPeriod): Promise<ListingInsights | null> {
    const { data } = await apiFetch<{ insights?: ListingInsights }>(`/api/account/public-profile/insights?vertical=${vertical}&period=${period}`);
    return data?.insights ?? null;
}

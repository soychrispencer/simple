import { logger } from '@simple/logger';
import { fetchExternal } from '../../lib/fetch-external.js';
import { reuseRecent } from '../../lib/reuse-recent.js';
import { asObject, asString } from '../shared/helpers.js';

export type PartnerFeed = {
    id: string;
    /** Variable de entorno con la dirección del feed autorizado. Sin ella, la fuente no aporta nada. */
    envUrlKey: string;
};

/** Mínimo de avisos comparables para dar un precio. Con menos se responde que faltan datos. */
export const MIN_COMPARABLES = 3;

function extractItems(payload: unknown): unknown[] {
    if (Array.isArray(payload)) return payload;
    const { items, records } = asObject(payload);
    if (Array.isArray(items)) return items;
    return Array.isArray(records) ? records : [];
}

/**
 * Referencias de mercado externas. Solo entrega lo que responde un feed configurado:
 * nunca hay datos de relleno. Si un feed falla, conserva lo último que entregó.
 */
export function createPartnerFeeds<T>(feeds: PartnerFeed[], parse: (feedId: string, raw: unknown) => T | null) {
    const recordsByFeed = new Map<string, T[]>();

    async function load(): Promise<void> {
        await Promise.all(feeds.map(async (feed) => {
            const url = asString(process.env[feed.envUrlKey]);
            if (!url) {
                recordsByFeed.delete(feed.id);
                return;
            }
            try {
                const response = await fetchExternal(url);
                if (!response.ok) throw new Error(`respondió ${response.status}`);
                recordsByFeed.set(feed.id, extractItems(await response.json())
                    .map((item) => parse(feed.id, item))
                    .filter((item): item is NonNullable<typeof item> => item !== null));
            } catch (error) {
                logger.warn(`[tasador] No se pudo leer ${feed.id}:`, { error: error instanceof Error ? error.message : String(error) });
            }
        }));
    }

    return {
        /** Cada estimación la pide: se reutiliza por diez minutos. */
        refresh: reuseRecent(load, 10 * 60_000),
        getRecords: (): T[] => [...recordsByFeed.values()].flat(),
    };
}

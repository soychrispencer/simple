import { sql } from 'drizzle-orm';

const TTL_MS = 10 * 60_000;
const MIN_TOGETHER = 3;
const cache = new Map<string, { at: number; pairs: Map<string, string[]> }>();

export function clearSuggestionCache(): void {
    cache.clear();
}

/**
 * "Suele pedirse con…": productos que coinciden de verdad en los pedidos de los
 * últimos 90 días. Se pondera por lo popular de cada uno, para no sugerir siempre
 * lo que ya pide todo el mundo. Con pocos datos no sugiere nada.
 */
export async function frequentlyTogether(db: any, locationId: string): Promise<Map<string, string[]>> {
    const cached = cache.get(locationId);
    if (cached && Date.now() - cached.at < TTL_MS) return cached.pairs;
    const rows = await db.execute(sql`
        WITH lines AS (
            SELECT DISTINCT i.order_id, i.product_id
            FROM resto_order_items i JOIN resto_orders o ON o.id = i.order_id
            WHERE o.location_id = ${locationId} AND o.status <> 'cancelled' AND i.product_id IS NOT NULL
              AND o.placed_at > now() - interval '90 days'
        ), totals AS (SELECT product_id, count(*) AS n FROM lines GROUP BY product_id),
        pairs AS (
            SELECT a.product_id AS product, b.product_id AS other, count(*) AS together
            FROM lines a JOIN lines b ON b.order_id = a.order_id AND b.product_id <> a.product_id
            GROUP BY 1, 2 HAVING count(*) >= ${MIN_TOGETHER}
        ), ranked AS (
            SELECT p.product, p.other, row_number() OVER (PARTITION BY p.product ORDER BY p.together / sqrt(t.n) DESC, p.together DESC, p.other) AS place
            FROM pairs p JOIN totals t ON t.product_id = p.other
        )
        SELECT product, other FROM ranked WHERE place <= 3 ORDER BY product, place`) as Array<{ product: string; other: string }>;
    const pairs = new Map<string, string[]>();
    for (const row of rows) pairs.set(row.product, [...(pairs.get(row.product) ?? []), row.other]);
    cache.set(locationId, { at: Date.now(), pairs });
    return pairs;
}

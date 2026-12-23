import { and, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { restoStockMovements, type RestoUnit } from '../../../db/schema/resto.js';
import { localDate } from '../reports/service.js';
import type { RestoActor, RestoLocationRow } from '../tenant/service.js';
import { getInventory } from './service.js';
import { round3 } from './stock.js';

const DAY_MS = 86_400_000;
const HISTORY_DAYS = 28;
/** Con dos semanas ya se puede distinguir un viernes de un lunes. */
const WEEKDAY_HISTORY_DAYS = 14;

export type ShoppingItemDto = {
    ingredientId: string;
    name: string;
    unit: RestoUnit;
    onHand: number;
    minimum: number;
    /** Lo que se espera usar en esos días. */
    expected: number;
    /** Lo que falta para cubrirlo y conservar el mínimo. */
    suggested: number;
    estimatedCostMinor: number | null;
};
export type ShoppingListDto = { days: number; historyDays: number; items: ShoppingItemDto[]; estimatedTotalMinor: number | null };

const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(Date.parse(date)).getUTCDay();

/**
 * Consumo esperado desde `today` por `days` días. `usage` trae lo consumido por fecha hasta ayer.
 * Con historia suficiente promedia por día de la semana; si no, usa el promedio diario.
 */
export function expectedUsage(usage: Map<string, number>, firstDay: string, today: string, days: number): number {
    const history = Math.round((Date.parse(today) - Date.parse(firstDay)) / DAY_MS);
    if (history <= 0) return 0;
    const past = Array.from({ length: history }, (_, index) => addDays(firstDay, index));
    const average = (dates: string[]) => dates.reduce((sum, date) => sum + (usage.get(date) ?? 0), 0) / dates.length;
    if (history < WEEKDAY_HISTORY_DAYS) return round3(Math.max(0, average(past) * days));
    const next = Array.from({ length: days }, (_, index) => addDays(today, index));
    return round3(Math.max(0, next.reduce((sum, date) => sum + average(past.filter((day) => weekday(day) === weekday(date))), 0)));
}

/** Lista de compra según lo que se usó en las últimas cuatro semanas, contando mermas. */
export async function getShoppingList(db: any, actor: RestoActor, location: RestoLocationRow, days: number, now = new Date()): Promise<ShoppingListDto> {
    const today = localDate(location.timezone, now);
    const since = addDays(today, -HISTORY_DAYS);
    const day = sql<string>`to_char(${restoStockMovements.createdAt} at time zone ${location.timezone}, 'YYYY-MM-DD')`;
    const [inventory, rows] = await Promise.all([
        getInventory(db, actor, location),
        db.select({ ingredientId: restoStockMovements.ingredientId, day, used: sql<number>`(-sum(${restoStockMovements.quantity}))::float8` }).from(restoStockMovements)
            .where(and(
                eq(restoStockMovements.locationId, location.id),
                // Lo que se fue en una preparación o a otro local también hay que reponerlo.
                or(
                    inArray(restoStockMovements.kind, ['sale', 'sale_reversal', 'waste', 'transfer_out']),
                    and(eq(restoStockMovements.kind, 'production'), lt(restoStockMovements.quantity, 0)),
                ),
                sql`${restoStockMovements.createdAt} >= (${since}::timestamp at time zone ${location.timezone})`,
                sql`${restoStockMovements.createdAt} < (${today}::timestamp at time zone ${location.timezone})`,
            ))
            .groupBy(restoStockMovements.ingredientId, sql`2`),
    ]);
    const firstDay = rows.reduce((first: string, row: any) => (row.day < first ? row.day : first), today);
    // Una preparación no se compra: se compra lo que lleva.
    const items = inventory.ingredients.filter((ingredient) => ingredient.preparation === null).flatMap((ingredient) => {
        const usage = new Map<string, number>(rows.filter((row: any) => row.ingredientId === ingredient.id).map((row: any) => [row.day, row.used]));
        const expected = expectedUsage(usage, firstDay, today, days);
        const suggested = round3(expected + ingredient.minimum - Math.max(0, ingredient.onHand));
        if (suggested <= 0) return [];
        return [{
            ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, onHand: ingredient.onHand, minimum: ingredient.minimum, expected, suggested,
            estimatedCostMinor: ingredient.unitCostMinor === null ? null : Math.round(suggested * ingredient.unitCostMinor),
        }];
    });
    return {
        days,
        historyDays: Math.round((Date.parse(today) - Date.parse(firstDay)) / DAY_MS),
        items,
        estimatedTotalMinor: inventory.canSeeCosts ? items.reduce((sum, item) => sum + (item.estimatedCostMinor ?? 0), 0) : null,
    };
}

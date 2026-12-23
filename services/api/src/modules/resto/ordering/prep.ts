import type { RestoOrderItemModifier, RestoOrderStatus, RestoPrepState } from '../../../db/schema/resto.js';

/** Lo que no tiene estación lo prepara la cocina. */
export const MAIN_STATION = 'main';

export type PrepItem = { id: string; stationId: string | null; modifiers: RestoOrderItemModifier[] | null; prep: Record<string, RestoPrepState> | null };
export type PrepMap = Record<string, RestoPrepState>;
export type PrepStep = 'start' | 'ready' | 'undo';

/** Estaciones que trabajan en una línea: la suya y las de los productos que lleva dentro si es un combo. */
export function stationsOf(item: Pick<PrepItem, 'stationId' | 'modifiers'>): string[] {
    return [...new Set([item.stationId ?? MAIN_STATION, ...(item.modifiers ?? []).filter((modifier) => modifier.productId).map((modifier) => modifier.stationId ?? MAIN_STATION)])];
}

/** Avance real de cada línea. Mientras nadie marque por estación, vale el estado del pedido. */
export function prepOf(status: RestoOrderStatus, items: readonly PrepItem[]): Map<string, PrepMap> {
    const tracked = items.some((item) => item.prep);
    const whole: RestoPrepState = status === 'received' ? 'new' : status === 'preparing' ? 'doing' : 'done';
    return new Map(items.map((item) => [item.id, Object.fromEntries(stationsOf(item).map((station) => [station, tracked && whole === 'doing' ? item.prep?.[station] ?? 'new' : whole]))]));
}

/** Aplica un paso a lo que toca una estación (null = todas) y dice en qué queda el pedido. */
export function applyPrep(
    status: RestoOrderStatus,
    items: readonly PrepItem[],
    input: { station: string | null; itemIds: readonly string[] | null; step: PrepStep },
): { prep: Map<string, PrepMap>; status: 'received' | 'preparing' | 'ready'; touched: boolean } {
    const next: RestoPrepState = input.step === 'ready' ? 'done' : 'doing';
    let touched = false;
    const prep = new Map([...prepOf(status, items)].map(([id, current]) => {
        if (input.itemIds && !input.itemIds.includes(id)) return [id, current];
        return [id, Object.fromEntries(Object.entries(current).map(([station, state]) => {
            const applies = (!input.station || input.station === station) && state !== next
                && (input.step === 'start' ? state === 'new' : input.step === 'undo' ? state === 'done' : true);
            if (applies) touched = true;
            return [station, applies ? next : state];
        }))];
    }));
    const states = [...prep.values()].flatMap((entry) => Object.values(entry));
    return { prep, touched, status: states.every((state) => state === 'done') ? 'ready' : states.every((state) => state === 'new') ? 'received' : 'preparing' };
}

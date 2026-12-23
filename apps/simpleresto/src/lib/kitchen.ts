import type { RestoOrder } from './resto-api';

/** Lo que no tiene estación lo prepara la cocina. */
export const MAIN_STATION = 'main';

export type KitchenStage = 'received' | 'preparing' | 'ready';
export type KitchenItem = RestoOrder['items'][number] & { state: 'new' | 'doing' | 'done' };
export type KitchenCard = { order: RestoOrder; stage: KitchenStage; items: KitchenItem[] };

/** Lo que le toca de un pedido a una estación (null = todas) y en qué va. null si no le toca nada. */
export function kitchenCard(order: RestoOrder, station: string | null): KitchenCard | null {
    const items = order.items.flatMap((item): KitchenItem[] => {
        const states = station ? (item.prep[station] ? [item.prep[station]] : []) : Object.values(item.prep);
        if (states.length === 0) return [];
        return [{ ...item, state: states.every((state) => state === 'done') ? 'done' : states.every((state) => state === 'new') ? 'new' : 'doing' }];
    });
    if (items.length === 0) return null;
    const stage = items.every((item) => item.state === 'done') ? 'ready' : items.every((item) => item.state === 'new') ? 'received' : 'preparing';
    return { order, items, stage };
}

/** Total por producto de lo que falta preparar, para cocinar por tandas. */
export function kitchenTotals(cards: readonly KitchenCard[]): Array<{ key: string; name: string; options: string; quantity: number }> {
    const totals = new Map<string, { key: string; name: string; options: string; quantity: number }>();
    for (const item of cards.flatMap((card) => card.items)) {
        if (item.state === 'done') continue;
        const options = item.modifiers.map((modifier) => modifier.option).join(' · ');
        const key = JSON.stringify([item.name, options]);
        const line = totals.get(key) ?? { key, name: item.name, options, quantity: 0 };
        line.quantity += item.quantity;
        totals.set(key, line);
    }
    return [...totals.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}

import { describe, expect, it } from 'vitest';
import { applyPrep, prepOf, stationsOf, type PrepItem } from './prep.js';

const item = (id: string, stationId: string | null, extra: Partial<PrepItem> = {}): PrepItem => ({ id, stationId, modifiers: [], prep: null, ...extra });

describe('avance por estación', () => {
    const burger = item('burger', null);
    const beer = item('beer', 'bar');

    it('el pedido queda listo cuando terminan todas las estaciones', () => {
        const first = applyPrep('received', [burger, beer], { station: 'bar', itemIds: null, step: 'ready' });
        expect(first.status).toBe('preparing');
        expect(first.prep.get('burger')).toEqual({ main: 'new' });
        const items = [burger, beer].map((entry) => ({ ...entry, prep: first.prep.get(entry.id)! }));
        expect(applyPrep('preparing', items, { station: 'main', itemIds: null, step: 'ready' }).status).toBe('ready');
    });

    it('un combo lo trabajan sus dos estaciones', () => {
        const combo = item('combo', null, { modifiers: [{ group: 'Bebida', option: 'Schop', priceDeltaMinor: 0, productId: 'p', stationId: 'bar' }] });
        expect(stationsOf(combo)).toEqual(['main', 'bar']);
        expect(applyPrep('preparing', [combo], { station: 'main', itemIds: null, step: 'ready' }).status).toBe('preparing');
    });

    it('sin marcas propias vale el estado del pedido, y deshacer lo devuelve a preparación', () => {
        expect(prepOf('preparing', [burger]).get('burger')).toEqual({ main: 'doing' });
        const undone = applyPrep('ready', [burger, beer], { station: null, itemIds: ['beer'], step: 'undo' });
        expect(undone.status).toBe('preparing');
        expect(undone.prep.get('burger')).toEqual({ main: 'done' });
        expect(applyPrep('ready', [burger], { station: null, itemIds: null, step: 'ready' }).touched).toBe(false);
    });
});

import { describe, expect, it } from 'vitest';
import { arrangeZone, fits, rowsOf } from './floor';
import type { RestoTable } from './resto-api';

const table = (id: string, floor: Partial<RestoTable['floor']> = {}, capacity: number | null = null) =>
    ({ id, capacity, floor: { x: null, y: null, w: 4, h: 4, shape: 'square', ...floor } }) as RestoTable;

describe('plano del salón', () => {
    it('acomoda las mesas nuevas sin encimarlas ni mover las que ya tienen lugar', () => {
        const places = arrangeZone([table('a'), table('b', { x: 0, y: 0 }), table('c', {}, 8), ...Array.from({ length: 12 }, (_, i) => table(`n${i}`))]);
        expect(places.find((place) => place.id === 'b')).toMatchObject({ x: 0, y: 0 });
        expect(places.find((place) => place.id === 'c')?.w).toBe(6);
        for (const place of places) expect(fits(place, places)).toBe(true);
    });

    it('no deja salirse del plano ni encimarse', () => {
        const place = { id: 'a', x: 20, y: 0, w: 4, h: 4, shape: 'square' as const };
        expect(fits(place, [])).toBe(true);
        expect(fits({ ...place, x: 21 }, [])).toBe(false);
        expect(fits(place, [{ ...place, id: 'b', x: 17 }])).toBe(false);
        expect(fits(place, [{ ...place, id: 'b', x: 16 }])).toBe(true);
        expect(rowsOf([{ ...place, y: 10 }])).toBe(15);
    });
});

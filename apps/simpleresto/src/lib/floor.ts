import type { RestoTable } from './resto-api';

/** Plano del salón: cuadrícula de 24 columnas; cada zona tiene la suya. */
export const FLOOR_COLUMNS = 24;
export const FLOOR_ROWS = 60;
export const TABLE_MIN = 3;
export const TABLE_MAX = 12;

export type FloorPlace = { id: string; x: number; y: number; w: number; h: number; shape: 'square' | 'round' };

const overlaps = (a: FloorPlace, b: FloorPlace, gap = 0) => a.id !== b.id && a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export function fits(place: FloorPlace, others: FloorPlace[]): boolean {
    return place.x >= 0 && place.y >= 0 && place.w >= TABLE_MIN && place.h >= TABLE_MIN && place.w <= TABLE_MAX && place.h <= TABLE_MAX
        && place.x + place.w <= FLOOR_COLUMNS && place.y + place.h <= FLOOR_ROWS && !others.some((other) => overlaps(place, other));
}

/** Ubica las mesas de una zona. Las que no tienen lugar toman el primer espacio libre, con un pasillo alrededor. */
export function arrangeZone(tables: RestoTable[]): FloorPlace[] {
    const placed = tables.filter((table) => table.floor.x !== null && table.floor.y !== null)
        .map((table): FloorPlace => ({ id: table.id, x: table.floor.x!, y: table.floor.y!, w: table.floor.w, h: table.floor.h, shape: table.floor.shape }));
    for (const table of tables) {
        if (table.floor.x !== null) continue;
        const size = { id: table.id, w: (table.capacity ?? 0) > 4 ? 6 : table.floor.w, h: table.floor.h, shape: table.floor.shape };
        placed.push(firstFree(size, placed));
    }
    return placed;
}

function firstFree(size: Omit<FloorPlace, 'x' | 'y'>, placed: FloorPlace[]): FloorPlace {
    for (let y = 0; y + size.h <= FLOOR_ROWS; y++) {
        for (let x = 0; x + size.w <= FLOOR_COLUMNS; x++) {
            const place = { ...size, x, y };
            if (!placed.some((other) => overlaps(place, other, 1))) return place;
        }
    }
    return { ...size, x: 0, y: 0 };
}

/** Filas que ocupa el plano, con una de margen. */
export const rowsOf = (places: FloorPlace[]) => Math.min(FLOOR_ROWS, Math.max(8, ...places.map((place) => place.y + place.h + 1)));

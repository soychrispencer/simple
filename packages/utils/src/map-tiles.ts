/**
 * Fondo de los mapas: OpenStreetMap, que no pide llave.
 * Sus condiciones obligan a mostrar la atribución. El modo oscuro se logra por CSS (theme-base.css).
 */
export const MAP_TILES = {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
} as const;

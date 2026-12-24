import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../..');

/** Tope de `style={{` por carpeta. Solo puede bajar: usa clases del tema en vez de estilos inline. */
const LIMITS: Record<string, number> = {
    'apps/simpleadmin': 3,
    'apps/simpleagenda': 136,
    'apps/simpleautos': 19,
    'apps/simplefans': 158,
    'apps/simpleplataforma': 0,
    'apps/simplepropiedades': 18,
    'apps/simpleserenatas': 4,
    'apps/simpletickets': 1,
    'apps/simpletiendas': 1,
    'packages/auth': 10,
    'packages/config': 0,
    'packages/logger': 0,
    'packages/marketplace-header': 4,
    'packages/simulador-ui': 2,
    'packages/types': 0,
    'packages/ui': 226,
    'packages/utils': 0,
};

function countInlineStyles(dir: string): number {
    return readdirSync(dir, { withFileTypes: true }).reduce((total, entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return total + countInlineStyles(path);
        // Las imágenes para compartir (ImageResponse) solo admiten estilos inline.
        if (!entry.name.endsWith('.tsx') || /(og|opengraph|twitter)-image/.test(entry.name)) return total;
        return total + (readFileSync(path, 'utf8').match(/style=\{\{/g)?.length ?? 0);
    }, 0);
}

it.each(Object.entries(LIMITS))('%s no suma estilos inline', (folder, limit) => {
    expect(countInlineStyles(join(ROOT, folder, 'src'))).toBeLessThanOrEqual(limit);
});

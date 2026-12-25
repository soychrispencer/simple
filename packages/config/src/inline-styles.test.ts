import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../..');

/** Tope de `style={{` por carpeta. Solo puede bajar: usa clases del tema en vez de estilos inline. */
const LIMITS: Record<string, number> = {
    'apps/simpleadmin': 2,
    'apps/simpleagenda': 40,
    'apps/simpleautos': 5,
    'apps/simplefans': 30,
    'apps/simpleplataforma': 0,
    'apps/simplepropiedades': 0,
    'apps/simpleresto': 0,
    'apps/simpleserenatas': 0,
    'apps/simpletickets': 1,
    'apps/simpletiendas': 0,
    'packages/auth': 0,
    'packages/config': 0,
    'packages/logger': 0,
    'packages/marketplace-header': 0,
    'packages/simulador-ui': 1,
    'packages/types': 0,
    'packages/ui': 85,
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

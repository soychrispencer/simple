import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { getSimpleBrandArtwork, type SimpleAppId } from './index';

const APPS: SimpleAppId[] = ['simpleagenda', 'simpleautos', 'simplepropiedades', 'simpleserenatas', 'simplefans', 'simpletiendas', 'simpletickets', 'simpleresto', 'simpleadmin'];

it.each(APPS)('%s usa en su tema el mismo color que su ícono', (appId) => {
    const css = readFileSync(resolve(import.meta.dirname, `../../../apps/${appId}/src/app/globals.css`), 'utf8');
    const color = css.match(/--app-color:\s*(#[0-9a-f]{6})/i)?.[1].toUpperCase();
    expect(color).toBe(getSimpleBrandArtwork(appId).color.toUpperCase());
});

it('los íconos usan en el tema los mismos colores que los archivos de marca', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../../ui/src/theme-base.css'), 'utf8');
    const tiles = [...css.matchAll(/^\[data-brand="(simple(\w+))"\] \{ --brand-tile: var\(--app-\2\); \}/gm)];
    expect(tiles).toHaveLength(9);
    for (const [, appId, name] of tiles) expect(css).toContain(`    --app-${name}: ${getSimpleBrandArtwork(appId as SimpleAppId).color};`);
});

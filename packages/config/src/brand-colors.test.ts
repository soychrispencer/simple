import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { getSimpleAppBrand, type SimpleAppId } from './index';

const APPS: SimpleAppId[] = ['simpleautos', 'simplepropiedades', 'simpleserenatas', 'simplefans', 'simpletickets', 'simpletiendas', 'simpleplataforma', 'simpleadmin'];

it.each(APPS)('%s usa en su tema los mismos colores de marca que la configuración', (appId) => {
    const css = readFileSync(resolve(import.meta.dirname, `../../../apps/${appId}/src/app/globals.css`), 'utf8');
    const accents = [...css.matchAll(/--accent:\s*(#[0-9a-f]{6})/gi)].map((match) => match[1].toUpperCase());
    const brand = getSimpleAppBrand(appId);
    expect(accents).toEqual([brand.accentLight.toUpperCase(), brand.accentDark.toUpperCase()]);
});

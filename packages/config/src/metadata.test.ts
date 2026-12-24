import { describe, expect, it } from 'vitest';
import { buildSimpleAppMetadata, buildSimplePageMetadata, getSimpleAppBrand, type SimpleAppId } from './index';

const PUBLISHED: SimpleAppId[] = [
    'simpleautos', 'simplepropiedades', 'simpleagenda', 'simpleserenatas', 'simplefans', 'simpletiendas', 'simpleplataforma', 'simpleadmin',
];

describe('metadatos para buscadores', () => {
    it.each(PUBLISHED)('%s declara su dirección pública, nunca localhost', (appId) => {
        expect(getSimpleAppBrand(appId).siteUrl).toBe(`https://${appId}.app`);
        expect(JSON.stringify(buildSimpleAppMetadata(appId))).not.toContain('localhost');
    });

    it('cada página usa su propia dirección como oficial', () => {
        expect(buildSimpleAppMetadata('simpleautos').alternates.canonical).toBe('./');
    });

    it('agrega el nombre de la app una sola vez y limpia la descripción', () => {
        const meta = buildSimplePageMetadata('simpleautos', { title: 'Kia Sportage', description: `Línea uno\n\n${'x'.repeat(300)}` });
        expect(meta.title.absolute).toBe('Kia Sportage | SimpleAutos');
        expect(meta.description).toMatch(/^Línea uno x/);
        expect(meta.description.length).toBeLessThanOrEqual(160);
        expect(buildSimplePageMetadata('simpleautos', { title: 'Hola | SimpleAutos', description: 'a' }).title.absolute).toBe('Hola | SimpleAutos');
    });
});

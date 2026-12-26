import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getEmailBrandProfileForVertical, type EmailBrandVertical } from './email-brand.js';
import { ensureEmailLogoCache } from './email-brand-logo.js';
import { buildActionEmailPackage, emailParagraphs } from './email-template.js';

const VERTICALS: EmailBrandVertical[] = ['agenda', 'autos', 'propiedades', 'serenatas', 'tickets', 'fans', 'tiendas', 'resto', 'platform'];
const SRC = join(__dirname, '..');

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map((at) => {
        const value = parseInt(hex.slice(at, at + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('plantilla de los correos', () => {
    it('cada app lleva su logo y su color con texto legible encima', async () => {
        await ensureEmailLogoCache();
        for (const vertical of VERTICALS) {
            const brand = getEmailBrandProfileForVertical(vertical);
            const mail = buildActionEmailPackage({
                brand, headline: 'Hola', bodyHtml: emailParagraphs('Texto'), highlight: { value: 'Martes' }, buttonLabel: 'Abrir', actionUrl: brand.siteUrl,
            });
            expect(mail.attachments, vertical).toHaveLength(1);
            expect(mail.html).toContain(`cid:${mail.attachments[0]!.cid}`);
            const [light, dark] = [luminance(brand.color), luminance(brand.contrast)].sort((a, b) => b - a) as [number, number];
            expect((light + 0.05) / (dark + 0.05), vertical).toBeGreaterThan(4.5);
        }
    });

    it('escapa el contenido y respeta los párrafos', () => {
        expect(emailParagraphs('<b>uno</b>\n\ndos\ntres')).toMatch(/&lt;b&gt;uno&lt;\/b&gt;<\/p><p[^>]*>dos<br \/>tres/);
    });

    it('nadie escribe estilos de correo fuera de la plantilla', () => {
        const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
            .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('email-template.ts'));
        const offenders = files.filter((file) => /style="/.test(readFileSync(join(SRC, file), 'utf8')));
        expect(offenders.map((file) => relative('.', file))).toEqual([]);
    });
});

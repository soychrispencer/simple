import { describe, expect, it } from 'vitest';
import { parseNewsApp, parseNewsInput } from './input.js';

const base = { title: 'Lista de espera', body: 'Tus clientes pueden anotarse.' };

describe('parseNewsInput', () => {
    it('acepta una novedad sin enlace y la deja como borrador', () => {
        const result = parseNewsInput(base);
        expect(result).toEqual({ ok: true, value: { ...base, app: 'agenda', linkHref: null, linkLabel: null, published: false } });
    });

    it('acepta rutas internas y https', () => {
        for (const linkHref of ['/panel/publicidad', 'https://simpleagenda.app/para/barberias']) {
            expect(parseNewsInput({ ...base, linkHref }).ok).toBe(true);
        }
    });

    it('rechaza enlaces que salen del sitio de forma encubierta o ejecutan código', () => {
        for (const linkHref of ['//otro.sitio', '/\\otro.sitio', 'javascript:alert(1)', 'http://inseguro.cl']) {
            expect(parseNewsInput({ ...base, linkHref }).ok).toBe(false);
        }
    });

    it('pide título y texto', () => {
        expect(parseNewsInput({ title: '', body: 'algo' })).toEqual({ ok: false, error: 'Escribe un título.' });
        expect(parseNewsInput({ title: 'Algo', body: ' ' }).ok).toBe(false);
    });

    it('usa agenda si la app pedida no existe', () => {
        expect(parseNewsApp('otra')).toBe('agenda');
    });
});

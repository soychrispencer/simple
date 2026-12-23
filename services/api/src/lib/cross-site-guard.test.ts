import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { getAllowedOrigins } from './cors.js';
import { crossSiteGuard } from './cross-site-guard.js';

const app = new Hono();
app.use('*', crossSiteGuard({ isProduction: true }));
app.all('/x', (c) => c.json({ ok: true }));

function send(headers: Record<string, string>, method = 'POST') {
    return app.request('http://api.interna/x', { method, headers });
}
const session = { cookie: 'simple_session=abc' };

describe('crossSiteGuard', () => {
    it('rechaza cambios con sesión desde otro sitio', async () => {
        for (const origin of ['https://malo.example', 'https://simpletickets.app', 'null']) {
            expect((await send({ ...session, origin })).status).toBe(403);
        }
    });

    it('acepta las apps de Simple y el mismo dominio', async () => {
        expect((await send({ ...session, origin: 'https://simpleagenda.app' })).status).toBe(200);
        expect((await send({ ...session, origin: 'https://midominio.cl', 'x-forwarded-host': 'midominio.cl' })).status).toBe(200);
    });

    it('no afecta lecturas, webhooks ni visitas sin sesión', async () => {
        expect((await send({ ...session, origin: 'https://malo.example' }, 'GET')).status).toBe(200);
        expect((await send(session)).status).toBe(200);
        expect((await send({ origin: 'https://profesional.cl' })).status).toBe(200);
    });
});

describe('getAllowedOrigins', () => {
    it('en producción no confía en equipos locales ni en dominios ajenos', () => {
        const origins = getAllowedOrigins({ isProduction: true });
        expect([...origins].filter((origin) => /localhost|simpletickets/.test(origin))).toEqual([]);
        expect(getAllowedOrigins({ isProduction: false }).has('http://localhost:3000')).toBe(true);
    });
});

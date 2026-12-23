import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { isAllowedBrowserOrigin } from './cors.js';
import { SESSION_COOKIE_NAME } from './session-cookie.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function hostOf(value: string | undefined): string {
    return (value ?? '').split(',')[0]!.trim().toLowerCase();
}

/**
 * Evita que otro sitio haga cambios con la sesión de una persona (CSRF): en producción la cookie viaja
 * entre sitios. Si la petición modifica datos y trae sesión, su origen debe ser una app de Simple o el
 * mismo dominio. Sin sesión o sin origen (webhooks, servidores) pasa igual que siempre.
 */
export function crossSiteGuard(options?: { isProduction?: boolean }): MiddlewareHandler {
    return async (c, next) => {
        const origin = c.req.header('origin');
        if (SAFE_METHODS.has(c.req.method) || !origin || !getCookie(c, SESSION_COOKIE_NAME)) return next();
        if (isAllowedBrowserOrigin(origin, options)) return next();

        let originHost = '';
        try {
            originHost = new URL(origin).host.toLowerCase();
        } catch {
            // «null» u origen inválido: se rechaza abajo.
        }
        if (originHost && [hostOf(c.req.header('x-forwarded-host')), hostOf(c.req.header('host'))].includes(originHost)) return next();

        return c.json({ ok: false, error: 'Esta acción debe hacerse desde la app de Simple.' }, 403);
    };
}

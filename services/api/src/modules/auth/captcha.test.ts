import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMinimalDeps } from './auth-test-deps.js';
import { createAuthRouter } from './router.js';

describe('auth captcha config & verification', () => {
    const originalEnv = { ...process.env };
    let app: ReturnType<typeof createAuthRouter> | null = null;

    beforeEach(() => {
        delete process.env.RECAPTCHA_SECRET_KEY;
        delete process.env.RECAPTCHA_SITE_KEY;
        delete process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
        delete process.env.RECAPTCHA_MIN_SCORE;
    });

    afterEach(() => {
        (app as any)?.cleanup?.();
        app = null;
        process.env = { ...originalEnv };
        vi.restoreAllMocks();
    });

    it('GET /captcha-config exposes runtime siteKey and enabled status', async () => {
        process.env.RECAPTCHA_SECRET_KEY = 'secret-key';
        process.env.RECAPTCHA_SITE_KEY = 'site-key-123';
        app = createAuthRouter(createMinimalDeps());

        const res = await app.request('/captcha-config');
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({
            ok: true,
            enabled: true,
            siteKey: 'site-key-123',
        });
    });

    it('GET /captcha-config falls back to NEXT_PUBLIC_RECAPTCHA_SITE_KEY', async () => {
        process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY = 'public-site-key';
        app = createAuthRouter(createMinimalDeps());

        const res = await app.request('/captcha-config');
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({
            ok: true,
            enabled: false,
            siteKey: 'public-site-key',
        });
    });

    it('POST /register omits remoteip when clientId is unknown and accepts valid token', async () => {
        process.env.RECAPTCHA_SECRET_KEY = 'secret-key';
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
            new Response(JSON.stringify({ success: true, score: 0.9, action: 'register' }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
            }),
        );
        app = createAuthRouter(createMinimalDeps());

        const res = await app.request('/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Juan Perez',
                phone: '+56912345678',
                email: 'juan@example.com',
                password: 'Password123!',
                termsAccepted: true,
                captchaToken: 'valid-token',
            }),
        });

        expect(res.status).toBe(201);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const body = fetchMock.mock.calls[0]?.[1]?.body as URLSearchParams;
        expect(body.get('secret')).toBe('secret-key');
        expect(body.get('response')).toBe('valid-token');
        expect(body.has('remoteip')).toBe(false);
    });

    it('POST /register rejects when secret is configured and captchaToken is null', async () => {
        process.env.RECAPTCHA_SECRET_KEY = 'secret-key';
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        app = createAuthRouter(createMinimalDeps());

        const res = await app.request('/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Juan Perez',
                phone: '+56912345678',
                email: 'juan@example.com',
                password: 'Password123!',
                termsAccepted: true,
                captchaToken: null,
            }),
        });

        expect(res.status).toBe(400);
        await expect(res.json()).resolves.toEqual({
            ok: false,
            error: 'No pudimos validar el captcha. Intenta nuevamente.',
        });
        const [logged] = warnSpy.mock.calls.at(-1) ?? [];
        expect(logged).toContain('[auth captcha] verification failed: missing token');
        expect(logged).toContain('"hasSiteKeyConfigured":false');
    });
});

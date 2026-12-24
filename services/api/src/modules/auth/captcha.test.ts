import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAuthRouter, type AuthRouterDeps } from './router.js';

function createMinimalDeps(overrides: Partial<AuthRouterDeps> = {}): AuthRouterDeps {
    const emptySchema = z.object({}).passthrough();
    const registerSchema = z.object({
        name: z.string().min(1),
        phone: z.string().optional(),
        email: z.string().email(),
        password: z.string().min(8),
        termsAccepted: z.boolean(),
        captchaToken: z.string().trim().max(4096).nullable().optional(),
        returnTo: z.string().optional(),
    });
    return {
        db: {
            transaction: vi.fn(async (fn: any) => fn({
                insert: () => ({ values: () => ({ returning: async () => [{ id: 'user-1' }] }) }),
            })),
            update: () => ({ set: () => ({ where: async () => undefined }) }),
            select: () => ({ from: () => ({ where: async () => [] }) }),
            insert: () => ({ values: () => ({ onConflictDoUpdate: async () => undefined }) }),
            execute: async () => undefined,
        },
        eq: vi.fn(),
        and: vi.fn(),
        gt: vi.fn(),
        isNull: vi.fn(),
        sql: vi.fn((strings: TemplateStringsArray) => strings.join('')),
        tables: {
            users: { id: 'id' },
            passwordResetTokens: {},
            emailVerificationTokens: {},
            userPlatformAccess: { userId: 'userId', app: 'app', role: 'role', status: 'status', origin: 'origin', activatedAt: 'activatedAt', lastLoginAt: 'lastLoginAt' },
        },
        bcrypt: {
            hash: vi.fn(async () => 'hashed'),
            compare: vi.fn(async () => true),
        },
        getUserByEmail: vi.fn(async () => null),
        getUserById: vi.fn(async () => null),
        sanitizeUser: (u: any) => u,
        mapUserRowToAppUser: (u: any) => u,
        canAuthenticateUser: () => true,
        ensurePrimaryAccountForUser: vi.fn(async () => ({ id: 'acc-1' })),
        touchUserLastLoginAt: vi.fn(async () => undefined),
        setSession: vi.fn(),
        clearSession: vi.fn(),
        authUser: vi.fn(async () => null),
        getClientIdentifier: vi.fn(() => 'unknown'),
        consumeRateLimit: vi.fn(() => ({ ok: true, retryAfterSeconds: 0 })),
        clearRateLimit: vi.fn(),
        resolveBrowserOrigin: vi.fn(() => 'https://simplepropiedades.app'),
        isAuthEmailConfigured: vi.fn(() => false),
        issueEmailVerification: vi.fn(async () => undefined),
        sendPasswordResetEmail: vi.fn(async () => undefined),
        sendPasswordChangedEmail: vi.fn(async () => undefined),
        sendWelcomeEmail: vi.fn(async () => undefined),
        buildPasswordResetUrl: vi.fn(() => ''),
        hashOpaqueToken: vi.fn((t: string) => t),
        buildGoogleRedirectUri: vi.fn(() => ''),
        asString: (v: unknown) => (typeof v === 'string' ? v : ''),
        asObject: (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {}),
        safeEqualStrings: (a: string, b: string) => a === b,
        SESSION_SECRET: 'test-secret',
        AUTH_RATE_LIMIT_WINDOW_MS: 60_000,
        PASSWORD_RESET_TOKEN_TTL_MS: 60_000,
        loginSchema: emptySchema,
        registerSchema,
        passwordResetRequestSchema: emptySchema,
        passwordResetConfirmSchema: emptySchema,
        passwordChangeSchema: emptySchema,
        emailVerificationRequestSchema: emptySchema,
        emailVerificationConfirmSchema: emptySchema,
        getUserPendingEmail: vi.fn(async () => null),
        applyUserEmailChange: vi.fn(async () => undefined),
        ...overrides,
    };
}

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

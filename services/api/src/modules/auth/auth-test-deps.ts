import { vi } from 'vitest';
import { z } from 'zod';
import type { AuthRouterDeps } from './router.js';

/** Dependencias mínimas del módulo de acceso para sus pruebas. */
export function createMinimalDeps(overrides: Partial<AuthRouterDeps> = {}): AuthRouterDeps {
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

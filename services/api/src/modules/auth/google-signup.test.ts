import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMinimalDeps } from './auth-test-deps.js';
import { buildGoogleOAuthState } from './google-oauth-state.js';
import { createAuthRouter } from './router.js';

const fetchExternal = vi.hoisted(() => vi.fn());
vi.mock('../../lib/fetch-external.js', () => ({ fetchExternal }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function setup(options: { origin: string; existing?: Record<string, unknown>; verified?: boolean }) {
    fetchExternal
        .mockResolvedValueOnce(json({ access_token: 't' }))
        .mockResolvedValueOnce(json({ id: 'g-1', email: 'Ana@Example.com', name: 'Ana Soto', verified_email: options.verified ?? true }));
    const inserted: any[] = [];
    const updated: any[] = [];
    const base = createMinimalDeps();
    let stored: any = options.existing ?? null;
    const deps = createMinimalDeps({
        resolveBrowserOrigin: () => options.origin,
        getUserByEmail: async () => stored,
        getUserById: async () => stored,
        db: {
            ...base.db,
            insert: (table: any) => ({
                values: (values: any) => {
                    if (table !== base.tables.users && !values.email) return { onConflictDoUpdate: async () => undefined };
                    return {
                        onConflictDoNothing: () => ({
                            returning: async () => {
                                inserted.push(values);
                                stored = { id: 'user-1', ...values };
                                return [{ id: 'user-1' }];
                            },
                        }),
                    };
                },
            }),
            update: () => ({ set: (values: any) => { updated.push(values); return { where: async () => undefined }; } }),
        },
    });
    const app = createAuthRouter(deps);
    const state = buildGoogleOAuthState('test-secret', { nonce: 'n', origin: options.origin });
    const run = () => app.request('/google/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'c', state }),
    });
    return { run, inserted, updated, deps };
}

describe('registro con Google', () => {
    beforeEach(() => {
        process.env.GOOGLE_CLIENT_ID = 'id';
        process.env.GOOGLE_CLIENT_SECRET = 'secret';
        fetchExternal.mockReset();
    });
    afterEach(() => {
        delete process.env.GOOGLE_CLIENT_ID;
        delete process.env.GOOGLE_CLIENT_SECRET;
    });

    it.each([
        ['https://simpleagenda.app', 'simpleagenda'],
        ['https://simpletickets.example', 'simpletickets'],
    ])('crea la cuenta verificada y sin teléfono desde %s', async (origin, signupApp) => {
        const { run, inserted, deps } = setup({ origin });
        const res = await run();
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toMatchObject({ ok: true, isNewUser: true });
        expect(inserted).toHaveLength(1);
        expect(inserted[0]).toMatchObject({
            email: 'ana@example.com', status: 'verified', provider: 'google', role: 'user', phone: null, passwordHash: null, signupApp,
        });
        expect(deps.setSession).toHaveBeenCalledTimes(1);
        expect(deps.sendWelcomeEmail).toHaveBeenCalledTimes(1);
    });

    it('no crea cuentas desde Administración', async () => {
        const { run, inserted, deps } = setup({ origin: 'https://admin.simpleplataforma.app' });
        expect((await run()).status).toBe(404);
        expect(inserted).toHaveLength(0);
        expect(deps.setSession).not.toHaveBeenCalled();
    });

    it('rechaza un correo que Google no confirmó', async () => {
        const { run, inserted, deps } = setup({ origin: 'https://simpleagenda.app', verified: false });
        expect((await run()).status).toBe(403);
        expect(inserted).toHaveLength(0);
        expect(deps.setSession).not.toHaveBeenCalled();
    });

    it('descarta la contraseña de una cuenta que nunca confirmó su correo', async () => {
        const { run, updated } = setup({ origin: 'https://simpleagenda.app', existing: { id: 'u', email: 'ana@example.com', name: 'X', status: 'active', passwordHash: 'h' } });
        const res = await run();
        await expect(res.json()).resolves.toMatchObject({ ok: true, isNewUser: false });
        expect(updated[0]).toMatchObject({ status: 'verified', passwordHash: null });
    });

    it('conserva la contraseña de una cuenta ya confirmada', async () => {
        const { run, updated } = setup({ origin: 'https://simpleagenda.app', existing: { id: 'u', email: 'ana@example.com', name: 'X', status: 'verified', passwordHash: 'h' } });
        expect((await run()).status).toBe(200);
        expect(updated[0]).not.toHaveProperty('passwordHash');
    });
});

describe('WhatsApp en el registro con correo', () => {
    const register = (phone: string) => createAuthRouter(createMinimalDeps()).request('/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Ana Soto', phone, email: 'ana@example.com', password: 'Password123!', termsAccepted: true }),
    });

    it('es opcional', async () => {
        expect((await register('')).status).toBe(201);
    });
    it('si se escribe, debe ser válido', async () => {
        expect((await register('+56912')).status).toBe(400);
    });
});

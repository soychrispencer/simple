import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createSocialConnectRouter, type SocialConnectRouterDeps } from './social-connect-router.js';

function setup(role = 'owner') {
    const deps: SocialConnectRouterDeps = {
        authUser: async () => ({ id: 'user-1' }),
        parseVertical: () => 'autos',
        asString: (value) => (typeof value === 'string' ? value : ''),
        resolveBrowserOrigin: () => 'https://simpleautos.app',
        userCanUseInstagram: () => true,
        getEffectivePlanId: () => 'pro',
        getPrimaryAccountIdForUser: async () => 'account-1',
        getAccountMembershipFromDb: async () => ({ accountId: 'account-1', role }),
        canManageIntegration: () => true,
        getInstagramRequiredPlanIds: () => ['pro'],
        sanitizeBrowserReturnUrl: (url) => url,
        randomBytes,
        defaultOrigin: 'https://simpleautos.app',
        safeEqualStrings: (a, b) => a === b,
        getUserById: async (id) => ({ id }),
        canAuthenticateUser: () => true,
        authCookieSameSite: 'Lax',
        authCookieSecure: false,
    };
    const saveAccount = vi.fn(async (_input: Record<string, unknown>) => undefined);
    const app = createSocialConnectRouter(deps, {
        key: 'red',
        label: 'Red',
        stateCookie: 'red_state',
        isConfigured: () => true,
        buildAuthorizationUrl: ({ state }) => `https://red.test/authorize?state=${encodeURIComponent(state)}`,
        getAccount: () => null,
        accountToResponse: () => null,
        exchangeCode: async () => ({ accessToken: 'token', refreshToken: null, expiresInSeconds: 60, scopes: ['perfil'] }),
        loadProfile: async () => ({ record: { username: 'chris' }, connectedMessage: 'Cuenta @chris conectada.' }),
        saveAccount,
        disconnect: async () => undefined,
    });
    return { app, saveAccount };
}

describe('conexión de redes sociales', () => {
    it('conecta la cuenta y vuelve al panel con el aviso de la red', async () => {
        const { app, saveAccount } = setup();
        const start = await app.request('/connect?vertical=autos');
        expect(start.status).toBe(302);
        const state = new URL(start.headers.get('location') ?? '').searchParams.get('state') ?? '';
        const cookie = (start.headers.get('set-cookie') ?? '').split(';')[0];

        const back = await app.request(`/callback?code=abc&state=${encodeURIComponent(state)}`, { headers: { cookie } });
        const target = new URL(back.headers.get('location') ?? '');
        expect(target.searchParams.get('red')).toBe('connected');
        expect(target.searchParams.get('redMessage')).toBe('Cuenta @chris conectada.');
        expect(saveAccount).toHaveBeenCalledWith(expect.objectContaining({
            username: 'chris', userId: 'user-1', accountId: 'account-1', accessToken: 'token', status: 'connected',
        }));
    });

    it('rechaza un regreso sin sesión de conexión válida', async () => {
        const { app, saveAccount } = setup();
        const back = await app.request('/callback?code=abc&state=inventado');
        expect(new URL(back.headers.get('location') ?? '').searchParams.get('red')).toBe('error');
        expect(saveAccount).not.toHaveBeenCalled();
    });

    it('no deja conectar a quien no administra el espacio', async () => {
        const response = await setup('viewer').app.request('/connect?vertical=autos');
        expect(response.status).toBe(403);
    });
});

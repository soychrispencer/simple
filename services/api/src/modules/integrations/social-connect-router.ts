import { Hono } from 'hono';
import type { Context } from 'hono';
import type { VerticalType } from '@simple/types';
import {
    consumeIntegrationOAuthCookie,
    setIntegrationOAuthCookie,
} from './oauth-cookie.js';
import { getIntegrationFallbackReturn, resolveInstagramOAuthState, decodeOAuthStateParam, finalizeIntegrationReturnUrl, resolveIntegrationRequestHost } from './app-origin.js';
import { makeInstagramStatePayload, parseInstagramStatePayload } from '../instagram/oauth-state.js';
import { isSocialIntegrationAccessError } from './social-write-access.js';
import { canManageAccountRole } from '../accounts/permissions.js';

export interface SocialConnectRouterDeps {
    authUser: (c: Context) => Promise<{ id: string; role?: string } | null>;
    parseVertical: (v: string | undefined) => VerticalType;
    asString: (v: unknown) => string;
    resolveBrowserOrigin: (c: Context) => string | null;
    userCanUseInstagram: (user: { id: string; role?: string }, vertical: VerticalType, accountId?: string | null) => boolean;
    getEffectivePlanId: (user: { id: string; role?: string }, vertical: VerticalType, accountId?: string | null) => string;
    getPrimaryAccountIdForUser: (userId: string) => Promise<string | null>;
    getAccountMembershipFromDb?: (userId: string, accountId?: string) => Promise<{ accountId: string; role: string } | null>;
    canManageIntegration: (userId: string, accountId: string | null) => boolean;
    getInstagramRequiredPlanIds: () => string[];
    sanitizeBrowserReturnUrl: (url: string, fallback: string) => string;
    randomBytes: (size: number) => Buffer;
    defaultOrigin: string;
    safeEqualStrings: (a: string, b: string) => boolean;
    getUserById: (id: string) => Promise<{ id: string } | null>;
    canAuthenticateUser: (user: { id: string }) => boolean;
    authCookieSameSite: 'Lax' | 'Strict' | 'None';
    authCookieSecure: boolean;
}

type SocialTokens = {
    accessToken: string;
    refreshToken: string | null;
    expiresInSeconds: number | null;
    scopes: string[];
};

/** Lo propio de cada red. El resto del proceso de conexión es igual para todas. */
export interface SocialConnectProvider<Tokens extends SocialTokens = SocialTokens> {
    /** Identificador en rutas y parámetros de regreso, por ejemplo `tiktok`. */
    key: string;
    label: string;
    stateCookie: string;
    isConfigured: () => boolean;
    buildAuthorizationUrl: (input: { state: string }) => string;
    getAccount: (userId: string, vertical: VerticalType, accountId?: string | null) => unknown;
    accountToResponse: (account: unknown) => unknown;
    exchangeCode: (code: string) => Promise<Tokens>;
    /** Datos del perfil para guardar y el aviso de éxito. */
    loadProfile: (tokens: Tokens) => Promise<{ record: Record<string, unknown>; connectedMessage: string }>;
    saveAccount: (input: Record<string, unknown>) => Promise<unknown>;
    disconnect: (userId: string, vertical: VerticalType, accountId?: string | null) => Promise<void>;
}

export function createSocialConnectRouter<Tokens extends SocialTokens>(
    deps: SocialConnectRouterDeps,
    provider: SocialConnectProvider<Tokens>,
) {
    const app = new Hono();
    const { key, label } = provider;

    async function getCurrentAccountId(userId: string) {
        if (deps.getAccountMembershipFromDb) {
            return (await deps.getAccountMembershipFromDb(userId))?.accountId ?? null;
        }
        return deps.getPrimaryAccountIdForUser(userId);
    }

    async function canManageCurrentIntegration(userId: string, accountId: string | null) {
        if (deps.getAccountMembershipFromDb) {
            if (!accountId) return false;
            return canManageAccountRole((await deps.getAccountMembershipFromDb(userId, accountId))?.role);
        }
        return deps.canManageIntegration(userId, accountId);
    }

    app.get('/', async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);

        const vertical = deps.parseVertical(c.req.query('vertical'));
        const accountId = await getCurrentAccountId(user.id);
        const canManageIntegration = await canManageCurrentIntegration(user.id, accountId);
        const origin = deps.resolveBrowserOrigin(c);
        const fallbackReturn = origin ? `${origin}/panel/mi-cuenta/integraciones` : null;

        return c.json({
            ok: true,
            vertical,
            configured: provider.isConfigured(),
            eligible: deps.userCanUseInstagram(user, vertical, accountId),
            currentPlanId: deps.getEffectivePlanId(user, vertical, accountId),
            requiredPlanIds: deps.getInstagramRequiredPlanIds(),
            canManageIntegration,
            connectUrl: fallbackReturn && canManageIntegration && deps.userCanUseInstagram(user, vertical, accountId)
                ? `/api/integrations/${key}/connect?vertical=${encodeURIComponent(vertical)}&returnTo=${encodeURIComponent(fallbackReturn)}`
                : null,
            account: provider.accountToResponse(provider.getAccount(user.id, vertical, accountId)),
        });
    });

    app.get('/connect', async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const vertical = deps.parseVertical(c.req.query('vertical'));
        const accountId = await getCurrentAccountId(user.id);
        if (!await canManageCurrentIntegration(user.id, accountId)) {
            return c.json({ ok: false, error: `Solo quien administra este espacio puede conectar ${label}.` }, 403);
        }
        if (!deps.userCanUseInstagram(user, vertical, accountId)) {
            return c.json({ ok: false, error: `${label} está disponible solo para planes Pro y Empresa.` }, 403);
        }
        if (!provider.isConfigured()) {
            return c.json({ ok: false, error: `${label} no está configurado en este entorno.` }, 503);
        }

        const nonce = deps.randomBytes(24).toString('hex');
        const statePayload = makeInstagramStatePayload({
            nonce,
            userId: user.id,
            accountId,
            vertical,
        });
        setIntegrationOAuthCookie(c, provider.stateCookie, statePayload, { sameSite: deps.authCookieSameSite, secure: deps.authCookieSecure });

        return c.redirect(provider.buildAuthorizationUrl({ state: statePayload }));
    });

    app.get('/callback', async (c) => {
        const requestHost = resolveIntegrationRequestHost({
            host: c.req.header('host'),
            forwardedHost: c.req.header('x-forwarded-host'),
        });
        const stateParam = decodeOAuthStateParam(deps.asString(c.req.query('state')));
        const parseState = (raw: string) => parseInstagramStatePayload(raw, {
            asString: deps.asString,
            parseVertical: deps.parseVertical,
        });
        const statePayload = resolveInstagramOAuthState(
            stateParam,
            consumeIntegrationOAuthCookie(c, provider.stateCookie),
            parseState,
            deps.safeEqualStrings,
        );
        const vertical = statePayload?.vertical ?? 'autos';
        const returnTo = finalizeIntegrationReturnUrl(
            statePayload?.returnTo ?? getIntegrationFallbackReturn(vertical),
            vertical,
            requestHost,
        );

        const redirectWithStatus = (status: 'connected' | 'error', message?: string) => {
            const target = new URL(returnTo);
            target.searchParams.set(key, status);
            if (message) target.searchParams.set(`${key}Message`, message);
            return c.redirect(target.toString());
        };

        const code = deps.asString(c.req.query('code'));
        const errorReason = deps.asString(c.req.query('error_description')) || deps.asString(c.req.query('error'));

        if (errorReason) return redirectWithStatus('error', errorReason);
        if (!statePayload) {
            return redirectWithStatus('error', `La sesión de conexión con ${label} expiró. Intenta nuevamente.`);
        }
        if (!code) return redirectWithStatus('error', `${label} no devolvió un código de autorización válido.`);

        const user = await deps.getUserById(statePayload.userId);
        if (!user || !deps.canAuthenticateUser(user)) {
            return redirectWithStatus('error', `No pudimos validar tu sesión para conectar ${label}.`);
        }
        const accountId = statePayload.accountId ?? await getCurrentAccountId(user.id);
        if (!accountId || !await canManageCurrentIntegration(user.id, accountId)) {
            return redirectWithStatus('error', `Solo quien administra este espacio puede conectar ${label}.`);
        }
        if (!deps.userCanUseInstagram(user, statePayload.vertical, accountId)) {
            return redirectWithStatus('error', `${label} no está habilitado para el plan de este espacio.`);
        }

        try {
            const exchanged = await provider.exchangeCode(code);
            const { record, connectedMessage } = await provider.loadProfile(exchanged);
            await provider.saveAccount({
                ...record,
                userId: user.id,
                accountId,
                vertical: statePayload.vertical,
                accessToken: exchanged.accessToken,
                refreshToken: exchanged.refreshToken,
                tokenExpiresAt: exchanged.expiresInSeconds ? Date.now() + exchanged.expiresInSeconds * 1000 : null,
                scopes: exchanged.scopes,
                status: 'connected',
                lastSyncedAt: Date.now(),
                lastError: null,
            });
            return redirectWithStatus('connected', connectedMessage);
        } catch (error) {
            const message = error instanceof Error ? error.message : `No se pudo conectar con ${label}.`;
            return redirectWithStatus('error', message);
        }
    });

    app.post('/disconnect', async (c) => {
        const user = await deps.authUser(c);
        if (!user) return c.json({ ok: false, error: 'No autenticado' }, 401);
        const payload = await c.req.json().catch(() => null);
        const verticalRaw = payload && typeof payload === 'object'
            ? deps.asString((payload as Record<string, unknown>).vertical)
            : '';
        const vertical = deps.parseVertical(verticalRaw || c.req.query('vertical'));
        const accountId = await getCurrentAccountId(user.id);
        if (!await canManageCurrentIntegration(user.id, accountId)) {
            return c.json({ ok: false, error: `Solo quien administra este espacio puede desconectar ${label}.` }, 403);
        }
        try {
            await provider.disconnect(user.id, vertical, accountId);
        } catch (error) {
            if (isSocialIntegrationAccessError(error)) {
                return c.json({ ok: false, error: error.message }, 403);
            }
            throw error;
        }
        return c.json({ ok: true });
    });

    return app;
}

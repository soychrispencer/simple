'use client';

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { API_BASE } from '@simple/config';

import type { VerticalType } from '@simple/types';
import { clearTabMemory, readTabMemory, writeTabMemory } from '@simple/utils';
import { readSignupAttribution, resolveAppFromBrowser, type SimplePlatformApp } from './google-oauth';

type PlatformAccess = {
    app: SimplePlatformApp;
    label: string;
    status: 'active' | 'inactive' | 'suspended' | string;
    role: string;
    origin?: string | null;
    firstSeenAt?: string | null;
    activatedAt?: string | null;
    lastLoginAt?: string | null;
};

type User = {
    id: string;
    email: string;
    name: string;
    phone?: string | null;
    role: 'user' | 'admin' | 'superadmin';
    status: 'active' | 'verified' | 'suspended';
    primaryVertical?: VerticalType | null;
    avatar?: string;
    pendingEmail?: string | null;
    provider?: string | null;
    hasPassword?: boolean;
    lastLoginAt?: string | null;
    timezone?: string;
    residence?: {
        countryCode: string;
        regionId: string | null;
        regionName: string | null;
        localityId: string | null;
        localityName: string | null;
    };
    residenceCountryCode?: string;
    residenceRegionId?: string | null;
    residenceRegionName?: string | null;
    residenceLocalityId?: string | null;
    residenceLocalityName?: string | null;
    currentApp?: SimplePlatformApp | null;
    platformAccesses?: PlatformAccess[];
} | null;

type AuthActionResult = {
    ok: boolean;
    user?: NonNullable<User>;
    error?: string;
    code?: string;
    status?: number;
};

type AuthOpenOptions = {
    returnTo?: string;
    contextLabel?: string;
    /** Ingreso general desde la portada (no iba a nada en particular): al entrar, va a su panel. */
    goToPanel?: boolean;
};

type AuthContextType = {
    user: User;
    currentApp: SimplePlatformApp | null;
    isLoggedIn: boolean;
    /** La sesión se cerró sola (venció o se cerró en otra pestaña), no porque la persona saliera. */
    sessionEnded: boolean;
    authLoading: boolean;
    refreshSession: () => Promise<User>;
    login: (email: string, password: string) => Promise<AuthActionResult>;
    register: (input: { name: string; email: string; password: string; termsAccepted: boolean; captchaToken?: string | null; returnTo?: string }) => Promise<AuthActionResult>;
    activatePlatform: (app?: SimplePlatformApp) => Promise<AuthActionResult>;
    logout: () => Promise<void>;
    requireAuth: (callback?: () => void) => boolean;
    openAuth: (mode?: 'login' | 'register', options?: AuthOpenOptions) => void;
    closeAuth: () => void;
    authOpen: boolean;
    authInitialMode: 'login' | 'register';
    authOpenOptions: AuthOpenOptions | null;
};

const SESSION_MEMORY = 'session';
// En el servidor no hay pestaña que recordar.
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const AuthContext = createContext<AuthContextType | null>(null);

type AuthApiResponse = {
    ok?: boolean;
    error?: string;
    code?: string;
    user?: NonNullable<User>;
};

function sameUser(a: User, b: User): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.id === b.id
        && a.email === b.email
        && a.name === b.name
        && a.phone === b.phone
        && a.role === b.role
        && a.status === b.status
        && a.primaryVertical === b.primaryVertical
        && a.avatar === b.avatar
        && a.pendingEmail === b.pendingEmail
        && a.provider === b.provider
        && a.hasPassword === b.hasPassword
        && a.lastLoginAt === b.lastLoginAt
        && a.timezone === b.timezone
        && a.currentApp === b.currentApp
        && a.residence === b.residence
        && a.residenceCountryCode === b.residenceCountryCode
        && a.residenceRegionId === b.residenceRegionId
        && a.residenceRegionName === b.residenceRegionName
        && a.residenceLocalityId === b.residenceLocalityId
        && a.residenceLocalityName === b.residenceLocalityName
        && JSON.stringify(a.platformAccesses ?? []) === JSON.stringify(b.platformAccesses ?? []);
}

// Sin límite, una petición colgada (red móvil, proxy, SMTP lento en el API) deja el modal
// en "Creando..." para siempre. Con esto el usuario recibe un error y puede reintentar.
const AUTH_REQUEST_TIMEOUT_MS = 45_000;

async function authRequest(path: string, init?: RequestInit, appId?: SimplePlatformApp | null): Promise<{ status: number; data: AuthApiResponse | null }> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS);
    try {
        const currentApp = appId ?? resolveAppFromBrowser();
        const response = await fetch(`${API_BASE}${path}`, {
            ...init,
            signal: controller.signal,
            credentials: 'include',
            headers: {
                'Content-Type': 'application/json',
                ...(currentApp ? { 'X-Simple-App': currentApp } : {}),
                ...(init?.headers ?? {}),
            },
        });

        let data: AuthApiResponse | null = null;
        try {
            const contentType = response.headers.get('content-type') ?? '';
            const expectsJson = contentType.includes('application/json');
            const text = await response.text();
            if (text && expectsJson) {
                data = JSON.parse(text) as AuthApiResponse;
            }
        } catch (parseError) {
            console.warn('[AUTH] Ignoring non-JSON auth response:', { path, status: response.status, parseError });
        }
        
        return { status: response.status, data };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error('[AUTH] Fetch error:', path, message);
        return { status: 0, data: null };
    } finally {
        clearTimeout(timeoutId);
    }
}

export function AuthProvider({ children, appId }: { children: ReactNode; appId?: SimplePlatformApp }) {
    const [user, setUser] = useState<User>(null);
    const [sessionEnded, setSessionEnded] = useState(false);
    const [authOpen, setAuthOpen] = useState(false);
    const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
    const [authOpenOptions, setAuthOpenOptions] = useState<AuthOpenOptions | null>(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [pendingCallback, setPendingCallback] = useState<(() => void) | null>(null);
    const sessionRequestId = useRef(0);
    const sessionUser = useRef<User>(null);
    const currentApp = appId ?? resolveAppFromBrowser();

    const commitUser = useCallback((nextUser: User) => {
        // Lo recordado es de una sola persona.
        if (sessionUser.current?.id !== nextUser?.id) clearTabMemory();
        sessionUser.current = nextUser;
        if (nextUser) {
            setSessionEnded(false);
            writeTabMemory(SESSION_MEMORY, nextUser);
        }
        setUser(nextUser);
    }, []);

    const consumePendingCallback = useCallback(() => {
        if (!pendingCallback) return;
        pendingCallback();
        setPendingCallback(null);
    }, [pendingCallback]);

    // Al recargar, el panel se dibuja con la sesión recordada mientras el servidor la confirma.
    useBeforePaint(() => {
        const remembered = readTabMemory<NonNullable<User>>(SESSION_MEMORY);
        if (!remembered?.id) return;
        sessionUser.current = remembered;
        setUser(remembered);
        setAuthLoading(false);
    }, []);

    const refreshSession = useCallback(async (): Promise<User> => {
        const requestId = ++sessionRequestId.current;
        const { data } = await authRequest('/api/auth/me', { method: 'GET' }, appId);
        const nextUser = data?.user ?? null;
        if (sessionRequestId.current !== requestId) return sessionUser.current;
        const currentUser = sessionUser.current;
        const resolvedUser = sameUser(currentUser, nextUser) ? currentUser : nextUser;
        commitUser(resolvedUser);
        setAuthLoading(false);
        return resolvedUser;
    }, [appId, commitUser]);

    useEffect(() => {
        let mounted = true;
        const requestId = ++sessionRequestId.current;

        const bootstrapSession = async () => {
            const { status, data } = await authRequest('/api/auth/me', { method: 'GET' }, appId);
            if (!mounted || sessionRequestId.current !== requestId) return;
            const nextUser = data?.user ?? null;
            const currentUser = sessionUser.current;
            // Un corte de red o del servidor no es una sesión cerrada.
            if (currentUser && !nextUser && (status !== 200 || !data)) return;
            if (currentUser && !nextUser) setSessionEnded(true);
            commitUser(sameUser(currentUser, nextUser) ? currentUser : nextUser);
            setAuthLoading(false);
        };

        bootstrapSession();

        return () => {
            mounted = false;
        };
    }, [appId, commitUser]);

    const hasUser = Boolean(user);
    useEffect(() => {
        if (!hasUser) return;
        let checking = false;
        let lastCheck = Date.now();

        const checkSession = async () => {
            if (checking) return;
            checking = true;
            lastCheck = Date.now();
            const requestId = sessionRequestId.current;
            const { status, data } = await authRequest('/api/auth/me', { method: 'GET' }, appId);
            checking = false;
            // Un corte de red o del servidor no es una sesión cerrada.
            if (status !== 200 || !data || sessionRequestId.current !== requestId) return;
            const nextUser = data.user ?? null;
            if (!nextUser) setSessionEnded(true);
            if (!sameUser(sessionUser.current, nextUser)) commitUser(nextUser);
        };

        // Si el servidor rechaza una petición por falta de sesión, se confirma y se pide entrar de nuevo.
        const originalFetch = window.fetch;
        const observedFetch: typeof window.fetch = async (input, init) => {
            const response = await originalFetch.call(window, input, init);
            if (response.status === 401) {
                const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
                const apiOrigin = new URL(API_BASE || '/', window.location.href).origin;
                if (url.origin === apiOrigin && url.pathname.startsWith('/api/') && !url.pathname.startsWith('/api/auth/')) void checkSession();
            }
            return response;
        };
        window.fetch = observedFetch;

        const onVisible = () => {
            if (document.visibilityState === 'visible' && Date.now() - lastCheck > 60_000) void checkSession();
        };
        document.addEventListener('visibilitychange', onVisible);

        return () => {
            if (window.fetch === observedFetch) window.fetch = originalFetch;
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [appId, commitUser, hasUser]);

    const login = useCallback(
        async (email: string, password: string): Promise<AuthActionResult> => {
            const requestId = ++sessionRequestId.current;
            const { status, data } = await authRequest('/api/auth/login', {
                method: 'POST',
                body: JSON.stringify({ email, password }),
            }, appId);

            if (sessionRequestId.current !== requestId) {
                return { ok: false, error: 'La sesión cambió mientras iniciabas sesión. Inténtalo nuevamente.', status };
            }
            if (!data?.user) {
                setAuthLoading(false);
                const errorMsg = data?.error || (status === 0 ? 'Error de conexión con el servidor' : 'Error de inicio de sesión');
                return { ok: false, error: errorMsg, code: data?.code, status };
            }
            commitUser(data.user);
            setAuthLoading(false);
            if (data.user.status === 'verified') {
                setAuthOpen(false);
                setAuthOpenOptions(null);
                consumePendingCallback();
            }
            return { ok: true, user: data.user, status };
        },
        [appId, commitUser, consumePendingCallback]
    );

    const register = useCallback(
        async (input: { name: string; email: string; password: string; termsAccepted: boolean; captchaToken?: string | null; returnTo?: string }): Promise<AuthActionResult> => {
            const requestId = ++sessionRequestId.current;
            const attribution = readSignupAttribution();
            const { status, data } = await authRequest('/api/auth/register', {
                method: 'POST',
                body: JSON.stringify(attribution ? { ...input, attribution } : input),
            }, appId);

            if (sessionRequestId.current !== requestId) {
                return { ok: false, error: 'La sesión cambió mientras creabas tu cuenta. Inténtalo nuevamente.', status };
            }
            if (!data?.user) {
                setAuthLoading(false);
                const errorMsg = data?.error || (status === 0
                    ? 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo nuevamente.'
                    : undefined);
                return { ok: false, error: errorMsg, status };
            }
            commitUser(data.user);
            setAuthLoading(false);
            // Aviso para la analítica de cada app (p. ej. la conversión de registro en publicidad).
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('simple:auth-registered', { detail: { appId } }));
            }
            return { ok: true, user: data.user, status };
        },
        [appId, commitUser]
    );

    const activatePlatform = useCallback(async (app?: SimplePlatformApp): Promise<AuthActionResult> => {
        const requestId = ++sessionRequestId.current;
        const targetApp = app ?? appId ?? resolveAppFromBrowser();
        const { status, data } = await authRequest('/api/auth/platform-access/activate', {
            method: 'POST',
            body: JSON.stringify(targetApp ? { app: targetApp } : {}),
        }, appId);

        if (sessionRequestId.current !== requestId) {
            return { ok: false, error: 'La sesión cambió durante la activación. Inténtalo nuevamente.', status };
        }
        if (!data?.user) {
            setAuthLoading(false);
            return {
                ok: false,
                error: data?.error || (status === 0 ? 'Error de conexión con el servidor' : 'No pudimos activar esta plataforma.'),
                status,
            };
        }
        commitUser(data.user);
        setAuthLoading(false);
        return { ok: true, user: data.user, status };
    }, [appId, commitUser]);

    const logout = useCallback(async () => {
        ++sessionRequestId.current;
        commitUser(null);
        setSessionEnded(false);
        setAuthLoading(false);
        setAuthOpen(false);
        setAuthOpenOptions(null);
        setPendingCallback(null);
        await authRequest('/api/auth/logout', { method: 'POST' }, appId);
    }, [appId, commitUser]);

    const requireAuth = useCallback(
        (callback?: () => void): boolean => {
            if (user) return true;
            if (callback) setPendingCallback(() => callback);
            setAuthOpenOptions(null);
            setAuthOpen(true);
            return false;
        },
        [user]
    );

    const openAuth = useCallback((mode: 'login' | 'register' = 'login', options?: AuthOpenOptions) => {
        setAuthInitialMode(mode);
        setAuthOpenOptions(options ?? null);
        setAuthOpen(true);
    }, []);
    const closeAuth = useCallback(() => {
        setAuthOpen(false);
        setAuthOpenOptions(null);
        setPendingCallback(null);
    }, []);

    const value = useMemo<AuthContextType>(
        () => ({
            user,
            currentApp,
            isLoggedIn: !!user,
            sessionEnded,
            authLoading,
            refreshSession,
            login,
            register,
            activatePlatform,
            logout,
            requireAuth,
            openAuth,
            closeAuth,
            authOpen,
            authInitialMode,
            authOpenOptions,
        }),
        [activatePlatform, authInitialMode, authLoading, authOpen, authOpenOptions, closeAuth, currentApp, login, logout, openAuth, refreshSession, register, requireAuth, sessionEnded, user]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}

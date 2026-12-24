'use client';

import { useEffect, useRef, useState } from 'react';
import { getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { PanelButton } from '@simple/ui/panel';
import { AuthScreen, AuthStatus } from './auth-screen';
import { resolveNewUserReturnTo, resolveSafeInternalPath } from './core';
import { completeGoogleOAuthCallback, type GoogleOAuthCallbackResult } from './google-oauth';

export type GoogleCallbackPageProps = {
    appId: SimpleAppId;
    /** Destino si no quedó guardada la página desde la que se inició sesión. */
    defaultReturnTo?: string;
    /** Las cuentas nuevas parten en el panel. Desactivar en apps que no tienen `/panel`. */
    newUsersToPanel?: boolean;
};

const GENERIC_ERROR = 'No pudimos iniciar sesión con Google. Inténtalo de nuevo.';

export function GoogleCallbackPage({ appId, defaultReturnTo = '/', newUsersToPanel = true }: GoogleCallbackPageProps) {
    const brand = getSimpleAppBrand(appId);
    const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
    const [error, setError] = useState(GENERIC_ERROR);
    // El código de Google sirve una sola vez: se reutiliza si React repite el efecto.
    const exchange = useRef<Promise<GoogleOAuthCallbackResult> | null>(null);

    useEffect(() => {
        let active = true;
        let redirectTimer: ReturnType<typeof setTimeout> | undefined;

        if (!exchange.current) {
            const params = new URLSearchParams(window.location.search);
            const code = params.get('code');
            const state = params.get('state');
            if (!code || !state) {
                if (params.get('error') === 'access_denied') setError('Cancelaste el acceso con Google.');
                setStatus('error');
                return;
            }
            window.history.replaceState({}, '', window.location.pathname);
            exchange.current = completeGoogleOAuthCallback(code, state).catch(() => ({ ok: false }));
        }

        void exchange.current.then((result) => {
            if (!active) return;
            if (!result.ok) {
                setError(result.error || GENERIC_ERROR);
                setStatus('error');
                return;
            }

            const requested = resolveSafeInternalPath(sessionStorage.getItem('auth.returnTo'), defaultReturnTo);
            const target = result.isNewUser && newUsersToPanel ? resolveNewUserReturnTo(requested) : requested;
            setStatus('success');
            if (result.isNewUser) {
                window.dispatchEvent(new CustomEvent('simple:auth-registered', { detail: { appId, method: 'google' } }));
            }
            redirectTimer = setTimeout(() => {
                sessionStorage.removeItem('auth.returnTo');
                window.location.replace(target);
            }, result.isNewUser ? 1200 : 300);
        });

        return () => {
            active = false;
            clearTimeout(redirectTimer);
        };
    }, [appId, defaultReturnTo, newUsersToPanel]);

    return (
        <AuthScreen appId={appId}>
            {status === 'loading' ? (
                <AuthStatus status="loading" title="Conectando con Google">
                    <p className="mt-2 text-sm text-(--fg-muted)">Estamos verificando tu cuenta.</p>
                </AuthStatus>
            ) : null}
            {status === 'success' ? (
                <AuthStatus status="success" title={`Te damos la bienvenida a ${brand.name}`}>
                    <p className="mt-2 text-sm text-(--fg-muted)">Ya iniciaste sesión. Redirigiendo…</p>
                </AuthStatus>
            ) : null}
            {status === 'error' ? (
                <AuthStatus status="error" title="No pudimos conectar con Google">
                    <p className="mt-2 text-sm text-(--fg-muted)">{error}</p>
                    <PanelButton type="button" variant="primary" className="mt-5 w-full" onClick={() => window.location.replace('/')}>
                        Volver al inicio
                    </PanelButton>
                </AuthStatus>
            ) : null}
        </AuthScreen>
    );
}

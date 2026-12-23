'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE, getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { useAuth } from './auth-context';
import { AuthScreen, AuthStatus } from './auth-screen';
import { resolveSafeInternalPath } from './core';

export type ConfirmEmailPageProps = {
    appId: SimpleAppId;
    /** Destino si no viene `returnTo` en la URL ni en sessionStorage. */
    defaultReturnTo?: string;
};

export function ConfirmEmailPage({ appId, defaultReturnTo = '/panel' }: ConfirmEmailPageProps) {
    const router = useRouter();
    const { refreshSession } = useAuth();
    const brand = getSimpleAppBrand(appId);
    const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
    const [message, setMessage] = useState('Estamos confirmando tu correo.');
    const [returnTo, setReturnTo] = useState(defaultReturnTo);
    // Reuse the single-use token request across effect replays (React Strict Mode).
    const confirmation = useRef<Promise<{ ok: boolean; error?: string }> | null>(null);

    useEffect(() => {
        const search = new URLSearchParams(window.location.search);
        const token = search.get('token') ?? '';
        const requestedReturnTo = search.get('returnTo') || sessionStorage.getItem('auth.returnTo') || defaultReturnTo;
        const nextReturnTo = resolveSafeInternalPath(requestedReturnTo, defaultReturnTo);
        setReturnTo(nextReturnTo);

        if (!token) {
            setStatus('error');
            setMessage('El enlace de confirmación es inválido o ya no está disponible.');
            return;
        }

        let active = true;
        let redirectTimer: ReturnType<typeof setTimeout> | undefined;
        if (!confirmation.current) {
            confirmation.current = (async () => {
                const response = await fetch(`${API_BASE}/api/auth/email-verification/confirm`, {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ token }),
                });
                const data = (await response.json().catch(() => null)) as {
                    ok?: boolean;
                    error?: string;
                    user?: { status?: string };
                } | null;

                return { ok: response.ok && Boolean(data?.ok), error: data?.error };
            })();
        }
        void (async () => {
            try {
                const data = await confirmation.current!;
                if (!active) return;
                if (!data.ok) {
                    setStatus('error');
                    setMessage(data?.error || 'No pudimos confirmar tu correo.');
                    return;
                }

                await refreshSession();
                if (!active) return;

                setStatus('success');
                setMessage(`Tu correo quedó confirmado. Redirigiendo a ${brand.name}…`);
                redirectTimer = setTimeout(() => {
                    sessionStorage.removeItem('auth.returnTo');
                    window.location.replace(nextReturnTo);
                }, 1200);
            } catch {
                if (!active) return;
                setStatus('error');
                setMessage('No pudimos confirmar tu correo.');
            }
        })();
        return () => {
            active = false;
            if (redirectTimer) clearTimeout(redirectTimer);
        };
    }, [defaultReturnTo, brand.name, refreshSession]);

    return (
        <AuthScreen appId={appId}>
            {status === 'loading' ? (
                <AuthStatus status="loading" title="Confirmando correo">
                    <p className="mt-2 text-sm text-(--fg-muted)">{message}</p>
                </AuthStatus>
            ) : null}
            {status === 'success' ? (
                <AuthStatus status="success" title="Correo confirmado">
                    <p className="mt-2 text-sm text-(--fg-muted)">{message}</p>
                </AuthStatus>
            ) : null}
            {status === 'error' ? (
                <AuthStatus status="error" title="No pudimos confirmar tu correo">
                    <PanelNotice tone="error" className="mt-4 text-left">{message}</PanelNotice>
                    <p className="mt-3 text-sm text-(--fg-muted)">
                        Si ya confirmaste este enlace, inicia sesión para revisar tu cuenta.
                        Si solicitaste otro correo, abre el enlace del mensaje más reciente.
                    </p>
                    <PanelButton type="button" onClick={() => router.push(returnTo)} variant="primary" className="mt-5 w-full">
                        Volver a {brand.name}
                    </PanelButton>
                </AuthStatus>
            ) : null}
        </AuthScreen>
    );
}

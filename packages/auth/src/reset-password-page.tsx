'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { getSimpleAppBrand, type SimpleAppId } from '@simple/config';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { AuthScreen } from './auth-screen';
import { AUTH_PASSWORD_MIN_LENGTH, authRequest, resolveSafeInternalPath, type AuthApiResponse } from './core';
import { PasswordInput } from './password-input';

export type ResetPasswordPageProps = {
    appId: SimpleAppId;
    /** Destino si no viene `returnTo` en la URL ni en sessionStorage. */
    defaultReturnTo?: string;
};

export function ResetPasswordPage({ appId, defaultReturnTo = '/' }: ResetPasswordPageProps) {
    const router = useRouter();
    const brand = getSimpleAppBrand(appId);
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [done, setDone] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [returnTo, setReturnTo] = useState(defaultReturnTo);

    useEffect(() => {
        const search = new URLSearchParams(window.location.search);
        setToken(search.get('token') ?? '');
        setReturnTo(resolveSafeInternalPath(
            search.get('returnTo') || sessionStorage.getItem('auth.returnTo'),
            defaultReturnTo,
        ));
    }, [defaultReturnTo]);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        setError('');

        if (!token) return setError('El enlace de recuperación es inválido o expiró.');
        if (password.length < AUTH_PASSWORD_MIN_LENGTH) {
            return setError(`La nueva contraseña debe tener al menos ${AUTH_PASSWORD_MIN_LENGTH} caracteres.`);
        }
        if (password !== confirmPassword) return setError('Las contraseñas no coinciden.');

        setSubmitting(true);
        const { status, data } = await authRequest<AuthApiResponse>('/api/auth/password-reset/confirm', {
            method: 'POST',
            body: JSON.stringify({ token, password }),
        });
        setSubmitting(false);

        if (status !== 200 || !data?.ok) {
            setError(data?.error || 'No pudimos restablecer tu contraseña.');
            return;
        }
        setDone(true);
        window.setTimeout(() => {
            sessionStorage.removeItem('auth.returnTo');
            window.location.replace(returnTo);
        }, 1000);
    }

    return (
        <AuthScreen appId={appId}>
            <h1 className="text-xl font-semibold tracking-tight text-(--fg)">Restablecer contraseña</h1>
            <p className="mb-5 mt-2 text-sm text-(--fg-muted)">Elige una nueva contraseña para tu cuenta de {brand.name}.</p>
            {error ? <PanelNotice tone="error" className="mb-3">{error}</PanelNotice> : null}
            {done ? <PanelNotice tone="success" className="mb-3">Tu contraseña fue actualizada. Redirigiendo…</PanelNotice> : null}
            <form onSubmit={handleSubmit} className="space-y-3" aria-label="Restablecer contraseña">
                <PasswordInput
                    id="reset-password"
                    plain
                    value={password}
                    onChange={setPassword}
                    placeholder="Nueva contraseña"
                    autoComplete="new-password"
                    minLength={AUTH_PASSWORD_MIN_LENGTH}
                    required
                />
                <PasswordInput
                    id="reset-password-confirm"
                    plain
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="Repite la contraseña"
                    autoComplete="new-password"
                    minLength={AUTH_PASSWORD_MIN_LENGTH}
                    required
                />
                <PanelButton type="submit" variant="primary" className="w-full" disabled={submitting || done}>
                    {submitting ? 'Guardando…' : 'Guardar contraseña'}
                </PanelButton>
            </form>
            <PanelButton
                type="button"
                variant="secondary"
                className="mt-3 w-full"
                onClick={() => router.push(returnTo)}
                disabled={submitting || done}
            >
                Volver
            </PanelButton>
        </AuthScreen>
    );
}

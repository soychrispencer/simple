'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PanelButton, PanelNotice } from '@simple/ui/panel';
import { PasswordInput, resolveSafeInternalPath } from '@simple/auth';
import { API_BASE } from '@simple/config';

export default function ResetPasswordPage() {
    const router = useRouter();
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [returnTo, setReturnTo] = useState('/panel');

    useEffect(() => {
        const search = new URLSearchParams(window.location.search);
        setToken(search.get('token') ?? '');
        const nextReturnTo = search.get('returnTo') || sessionStorage.getItem('auth.returnTo') || '/panel';
        setReturnTo(resolveSafeInternalPath(nextReturnTo, '/panel'));
    }, []);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        setSuccess('');
        if (!token) {
            setError('El enlace de recuperación es inválido o expiró.');
            return;
        }
        if (password.length < 8) {
            setError('La nueva contraseña debe tener al menos 8 caracteres.');
            return;
        }
        if (password !== confirmPassword) {
            setError('Las contraseñas no coinciden.');
            return;
        }
        setSubmitting(true);
        try {
            const response = await fetch(`${API_BASE}/api/auth/password-reset/confirm`, {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, password }),
            });
            const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
            if (!response.ok || !data?.ok) {
                setError(data?.error || 'No pudimos restablecer tu contraseña.');
                return;
            }
            setSuccess('Tu contraseña fue actualizada. Redirigiendo...');
            window.setTimeout(() => {
                sessionStorage.removeItem('auth.returnTo');
                window.location.replace(returnTo);
            }, 1000);
        } catch {
            setError('No pudimos restablecer tu contraseña.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[4px]">
            <div className="mx-4 w-full max-w-md rounded-xl border border-(--border) bg-(--surface) p-6 sm:p-8">
                <h1 className="mb-2 text-xl font-semibold text-(--fg)">Restablecer contraseña</h1>
                <p className="mb-5 text-sm text-(--fg-muted)">Elige una nueva contraseña para tu cuenta de SimpleTickets.</p>
                {error ? <PanelNotice tone="error" className="mb-3">{error}</PanelNotice> : null}
                {success ? <PanelNotice tone="success" className="mb-3">{success}</PanelNotice> : null}
                <form onSubmit={handleSubmit} className="space-y-3">
                    <PasswordInput
                        id="reset-password"
                        plain
                        value={password}
                        onChange={setPassword}
                        placeholder="Nueva contraseña"
                        autoComplete="new-password"
                        minLength={8}
                        required
                    />
                    <PasswordInput
                        id="reset-password-confirm"
                        plain
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        placeholder="Repite la contraseña"
                        autoComplete="new-password"
                        minLength={8}
                        required
                    />
                    <PanelButton type="submit" variant="primary" className="w-full" disabled={submitting}>
                        {submitting ? 'Guardando...' : 'Guardar contraseña'}
                    </PanelButton>
                </form>
                <PanelButton type="button" variant="secondary" onClick={() => router.push(returnTo)} className="mt-3 w-full" disabled={submitting}>
                    Volver
                </PanelButton>
            </div>
        </div>
    );
}

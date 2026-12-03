'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PasswordInput, resolveSafeInternalPath } from '@simple/auth';
import { API_BASE } from '@simple/config';
import { PanelButton, PanelNotice } from '@simple/ui/panel';

export default function ResetPasswordPage() {
    const router = useRouter();
    const [token, setToken] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [returnTo, setReturnTo] = useState('/studio');

    useEffect(() => {
        const search = new URLSearchParams(window.location.search);
        setToken(search.get('token') ?? '');
        const nextReturnTo = search.get('returnTo') || sessionStorage.getItem('auth.returnTo') || '/studio';
        setReturnTo(resolveSafeInternalPath(nextReturnTo, '/studio'));
    }, []);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError('');
        setSuccess('');
        if (!token) return setError('El enlace es inválido o expiró.');
        if (password.length < 8) return setError('Mínimo 8 caracteres.');
        if (password !== confirmPassword) return setError('Las contraseñas no coinciden.');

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
                setError(data?.error || 'No pudimos actualizar tu contraseña.');
                return;
            }
            setSuccess('Contraseña actualizada. Redirigiendo…');
            window.setTimeout(() => window.location.replace(returnTo), 1000);
        } catch {
            setError('No pudimos actualizar tu contraseña.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[4px]">
            <div className="w-full max-w-md mx-4 rounded-xl p-6 border border-(--border) bg-(--surface)">
                <h1 className="text-xl font-semibold mb-2">Restablecer contraseña</h1>
                <p className="text-sm mb-4" style={{ color: 'var(--fg-muted)' }}>Elige una nueva contraseña para SimpleFans.</p>
                {error ? <PanelNotice tone="error" className="mb-3">{error}</PanelNotice> : null}
                {success ? <PanelNotice tone="success" className="mb-3">{success}</PanelNotice> : null}
                <form onSubmit={handleSubmit} className="space-y-3">
                    <PasswordInput id="reset-password" plain value={password} onChange={setPassword} placeholder="Nueva contraseña" autoComplete="new-password" required minLength={8} />
                    <PasswordInput id="reset-password-confirm" plain value={confirmPassword} onChange={setConfirmPassword} placeholder="Repite la contraseña" autoComplete="new-password" required minLength={8} />
                    <PanelButton type="submit" variant="primary" className="w-full" disabled={submitting}>
                        {submitting ? 'Guardando…' : 'Guardar contraseña'}
                    </PanelButton>
                </form>
                <PanelButton type="button" variant="secondary" onClick={() => router.push(returnTo)} className="w-full mt-3">
                    Volver
                </PanelButton>
            </div>
        </div>
    );
}

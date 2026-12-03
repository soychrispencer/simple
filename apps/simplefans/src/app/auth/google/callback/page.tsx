'use client';

import { useEffect, useState } from 'react';
import { IconCheck, IconX } from '@tabler/icons-react';
import { resolveNewUserReturnTo, resolveSafeInternalPath } from '@simple/auth';
import { PanelButton } from '@simple/ui/panel';

export default function GoogleCallbackPage() {
    const [error, setError] = useState<string | null>(null);
    const [welcome, setWelcome] = useState(false);

    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get('code');
        const state = urlParams.get('state');
        const googleError = urlParams.get('google_error');

        if (googleError) {
            setError(googleError);
            return;
        }
        if (!code || !state) {
            setError('Parámetros de autenticación inválidos');
            return;
        }

        window.history.replaceState({}, '', window.location.pathname);
        void handleCallback(code, state);
    }, []);

    async function handleCallback(code: string, state: string) {
        try {
            const res = await fetch('/api/auth/google/callback', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code, state }),
            });
            const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; isNewUser?: boolean };
            if (!res.ok || !data.ok) {
                throw new Error(data.error || 'Error al iniciar sesión con Google');
            }
            const requested = resolveSafeInternalPath(sessionStorage.getItem('auth.returnTo'), '/studio');
            sessionStorage.removeItem('auth.returnTo');
            const target = data.isNewUser ? resolveNewUserReturnTo(requested) : resolveSafeInternalPath(requested, '/studio');
            if (data.isNewUser) {
                setWelcome(true);
                setTimeout(() => window.location.replace(target), 1500);
            } else {
                window.location.replace(target);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al iniciar sesión con Google');
        }
    }

    if (error) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                <div className="w-full max-w-md mx-4 rounded-xl p-8 text-center border border-(--border) bg-(--surface)">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'var(--color-error-subtle)', color: 'var(--color-error)' }}>
                        <IconX size={22} />
                    </div>
                    <h2 className="text-xl font-semibold mb-2">Error de conexión</h2>
                    <p className="text-sm mb-4" style={{ color: 'var(--fg-muted)' }}>{error}</p>
                    <PanelButton type="button" variant="accent" onClick={() => window.location.replace('/')}>
                        Volver al inicio
                    </PanelButton>
                </div>
            </div>
        );
    }

    if (welcome) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                <div className="w-full max-w-md mx-4 rounded-xl p-8 text-center border border-(--border) bg-(--surface)">
                    <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'var(--color-success-subtle)', color: 'var(--color-success)' }}>
                        <IconCheck size={28} strokeWidth={2.5} />
                    </div>
                    <h2 className="text-xl font-semibold mb-2">Bienvenido a SimpleFans</h2>
                    <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>Preparando tu feed y estudio…</p>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
            <div className="w-full max-w-md mx-4 rounded-xl p-8 text-center border border-(--border) bg-(--surface)">
                <div className="animate-spin rounded-full h-10 w-10 border-b-2 mx-auto mb-4" style={{ borderColor: 'var(--accent)' }} />
                <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>Conectando con Google…</p>
            </div>
        </div>
    );
}

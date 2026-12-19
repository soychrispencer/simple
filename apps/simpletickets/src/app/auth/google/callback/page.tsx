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
            const requested = resolveSafeInternalPath(sessionStorage.getItem('auth.returnTo'), '/panel');
            sessionStorage.removeItem('auth.returnTo');
            const target = data.isNewUser ? resolveNewUserReturnTo(requested) : resolveSafeInternalPath(requested, '/panel');
            if (data.isNewUser) {
                setWelcome(true);
                setTimeout(() => window.location.replace(target), 1200);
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
                <div className="mx-4 w-full max-w-md rounded-xl border border-(--border) bg-(--surface) p-8 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-(--color-error-subtle) text-(--color-error)">
                        <IconX size={22} />
                    </div>
                    <h2 className="mb-2 text-xl font-semibold">Error de conexión</h2>
                    <p className="mb-4 text-sm text-(--fg-muted)">{error}</p>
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
                <div className="mx-4 w-full max-w-md rounded-xl border border-(--border) bg-(--surface) p-8 text-center">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-(--color-success-subtle) text-(--color-success)">
                        <IconCheck size={28} strokeWidth={2.5} />
                    </div>
                    <h2 className="mb-2 text-xl font-semibold">Bienvenido a SimpleTickets</h2>
                    <p className="text-sm text-(--fg-muted)">Preparando tu panel de organizador…</p>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
            <div className="mx-4 w-full max-w-md rounded-xl border border-(--border) bg-(--surface) p-8 text-center">
                <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-b-2 border-(--accent)" />
                <p className="text-sm text-(--fg-muted)">Conectando con Google…</p>
            </div>
        </div>
    );
}

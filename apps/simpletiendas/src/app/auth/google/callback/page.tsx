'use client';

import { useEffect, useState } from 'react';
import { IconCheck, IconX } from '@tabler/icons-react';
import { completeGoogleOAuthCallback, resolveNewUserReturnTo, resolveSafeInternalPath } from '@simple/auth';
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
            setError('Parámetros de autenticación inválidos.');
            return;
        }

        window.history.replaceState({}, '', window.location.pathname);
        void completeGoogleOAuthCallback(code, state).then((res) => {
            if (!res.ok) {
                setError(res.error || 'Error al iniciar sesión con Google.');
                return;
            }
            const requested = resolveSafeInternalPath(sessionStorage.getItem('auth.returnTo'), '/');
            sessionStorage.removeItem('auth.returnTo');
            const target = res.isNewUser ? resolveNewUserReturnTo(requested) : requested;
            if (res.isNewUser) {
                setWelcome(true);
                setTimeout(() => window.location.replace(target), 1100);
            } else {
                window.location.replace(target);
            }
        });
    }, []);

    if (error) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
                <div className="mx-4 w-full max-w-md rounded-xl border border-(--border) bg-(--surface) p-8 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-600">
                        <IconX size={22} />
                    </div>
                    <h2 className="mb-2 text-xl font-semibold">Error de conexión</h2>
                    <p className="mb-4 text-sm text-(--fg-muted)">{error}</p>
                    <PanelButton type="button" variant="primary" onClick={() => window.location.replace('/')}>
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
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                        <IconCheck size={28} stroke={2.5} />
                    </div>
                    <h2 className="mb-2 text-xl font-semibold">Bienvenido a SimpleTiendas</h2>
                    <p className="text-sm text-(--fg-muted)">Tu cuenta verificada está lista para comprar o vender sin comisiones.</p>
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

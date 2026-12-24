import { Suspense } from 'react';
import { AuthRouteRedirect } from './auth-route-redirect';

/** Dirección antigua de los correos de verificación: lleva a la página actual. */
export function VerifyEmailRedirectPage() {
    return (
        <Suspense fallback={<p className="p-8 text-center text-sm text-(--fg-muted)">Redirigiendo…</p>}>
            <AuthRouteRedirect target="/auth/confirmar-correo" />
        </Suspense>
    );
}

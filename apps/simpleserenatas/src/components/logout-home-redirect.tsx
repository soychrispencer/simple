'use client';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@simple/auth';

/** Red de seguridad: si la sesión termina fuera de `/`, volver al inicio. */
export function LogoutHomeRedirect() {
    const { user, sessionEnded, authLoading } = useAuth();
    const router = useRouter();
    const pathname = usePathname() ?? '/';
    const hadSessionRef = useRef(false);

    useEffect(() => {
        if (authLoading) return;

        if (user) {
            hadSessionRef.current = true;
            return;
        }

        if (!hadSessionRef.current) return;
        hadSessionRef.current = false;

        // Si la sesión venció, el panel pide entrar de nuevo sin perder el lugar.
        if (sessionEnded || pathname === '/') return;
        router.replace('/');
    }, [user, sessionEnded, authLoading, pathname, router]);

    return null;
}

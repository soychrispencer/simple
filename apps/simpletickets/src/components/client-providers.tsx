'use client';

import { useEffect } from 'react';
import { AuthModal, AuthProvider } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';
import { ToastProvider } from '@simple/ui/panel';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    // Permite abrir sin conexión las entradas ya vistas.
    useEffect(() => {
        if (process.env.NODE_ENV === 'production') void navigator.serviceWorker?.register('/sw.js').catch(() => {});
    }, []);
    return (
        <AuthProvider appId="simpletickets">
            <NavigationProvider>
                <ToastProvider>
                    <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">
                        {children}
                    </div>
                    <AuthModal
                        registerSubtitle="Compra entradas o crea tus eventos con la misma cuenta."
                        registerPhoneHint="Para avisos de tus eventos. Puedes agregarlo después."
                    />
                </ToastProvider>
            </NavigationProvider>
        </AuthProvider>
    );
}

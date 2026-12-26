'use client';

import { AuthModal, AuthProvider } from '@simple/auth';
import { PanelConfirmProvider } from '@simple/ui/panel';
import { NavigationProvider } from '@simple/ui/navigation';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider appId="simplefans">
            <NavigationProvider>
                <PanelConfirmProvider>
                    <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">{children}</div>
                </PanelConfirmProvider>
                <AuthModal
                    allowRegister
                    registerSubtitle="Sigue a tus creadores o abre tu propia página."
                    registerMinAge={18}
                    registerTerms={
                        <>
                            <a href="/terminos" target="_blank" className="auth-link">Términos</a>, la{' '}
                            <a href="/privacidad" target="_blank" className="auth-link">Política de privacidad</a> y la{' '}
                            <a href="/contenido" target="_blank" className="auth-link">Política de contenido</a>
                        </>
                    }
                />
            </NavigationProvider>
        </AuthProvider>
    );
}

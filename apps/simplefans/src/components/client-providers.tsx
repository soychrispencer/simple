'use client';

import { AuthModal, AuthProvider } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider appId="simplefans">
            <NavigationProvider>
                <div className="flex min-h-screen flex-col" style={{ background: 'var(--bg)', color: 'var(--fg)' }}>
                    {children}
                </div>
                <AuthModal
                    allowRegister
                    hideRegisterPhone
                    registerSubtitle="Gratis y en un minuto. Con la misma cuenta sigues a tus creadores o abres tu propio Estudio."
                    registerConsent={
                        <>
                            Tengo 18 años o más y acepto los{' '}
                            <a href="/terminos" target="_blank" className="font-medium underline" style={{ color: 'var(--fg)' }}>Términos</a>, la{' '}
                            <a href="/privacidad" target="_blank" className="font-medium underline" style={{ color: 'var(--fg)' }}>Política de privacidad</a> y la{' '}
                            <a href="/contenido" target="_blank" className="font-medium underline" style={{ color: 'var(--fg)' }}>Política de contenido</a>.
                        </>
                    }
                />
            </NavigationProvider>
        </AuthProvider>
    );
}

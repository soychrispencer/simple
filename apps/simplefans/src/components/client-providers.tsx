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
                <AuthModal allowRegister />
            </NavigationProvider>
        </AuthProvider>
    );
}

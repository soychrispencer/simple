'use client';

import { AuthModal, AuthProvider } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';
import { ToastProvider } from '@simple/ui/panel';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider appId="simpletickets">
            <NavigationProvider>
                <ToastProvider>
                    <div className="flex min-h-screen flex-col bg-(--bg) text-(--fg)">
                        {children}
                    </div>
                    <AuthModal allowRegister />
                </ToastProvider>
            </NavigationProvider>
        </AuthProvider>
    );
}

'use client';

import { AuthModal, AuthProvider } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';
import { ToastProvider } from '@simple/ui/panel';
import { CartProvider } from '@/context/cart-context';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider appId="simpletiendas">
            <NavigationProvider>
                <ToastProvider>
                    <CartProvider>
                        <div className="flex min-h-dvh flex-col bg-(--bg) text-(--fg)">
                            {children}
                        </div>
                        <AuthModal
                            allowRegister
                            registerPhoneHint="Para coordinar tus compras y ventas. Puedes agregarlo después."
                            registerSubtitle="Por seguridad antifraude, todas las compras y ventas en SimpleTiendas requieren cuenta verificada."
                        />
                    </CartProvider>
                </ToastProvider>
            </NavigationProvider>
        </AuthProvider>
    );
}

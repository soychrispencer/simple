'use client';

import { usePathname } from 'next/navigation';
import { AuthProvider, AuthModal } from '@simple/auth';
import { NavigationProvider } from '@simple/ui/navigation';
import { shouldShowMarketplaceSiteChrome, ScrollTopButton } from '@simple/ui/layout';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { MobileNav } from '@/components/layout/mobile-nav';

export function ClientProviders({ children }: { children: React.ReactNode }) {
    const pathname = usePathname() ?? '';
    const showSiteChrome = shouldShowMarketplaceSiteChrome(pathname);

    return (
        <AuthProvider appId="simplepropiedades">
            <NavigationProvider>
                {showSiteChrome ? (
                    <div className="flex flex-col min-h-dvh">
                        <Header />
                        <main className="flex-1">{children}</main>
                        <Footer />
                    </div>
                ) : (
                    <main className="min-h-dvh flex-1">{children}</main>
                )}
                {pathname !== '/alianzas-inmobiliarias' ? <MobileNav /> : null}
                <AuthModal
                    registerSubtitle="Publica tu propiedad, guarda favoritos y sigue tus publicaciones."
                    registerPhoneHint="Los interesados te contactarán ahí cuando publiques."
                />
                <ScrollTopButton />
            </NavigationProvider>
        </AuthProvider>
    );
}

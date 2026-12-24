'use client';

import { usePathname } from 'next/navigation';
import { AuthProvider, AuthModal } from '@simple/auth';
import { shouldShowMarketplaceSiteChrome } from '@simple/ui/layout';
import { Header } from '@/components/layout/header';
import { Footer } from '@/components/layout/footer';
import { isAgendaOperatorSitePath } from '@/lib/operator-site-path';
import { AgendaLaunchModeContext } from '@/components/layout/agenda-launch-mode-context';
import { MarketingAnalytics } from '@/components/analytics/marketing-analytics';

export function ClientProviders({ children, agendaLaunchMode }: { children: React.ReactNode; agendaLaunchMode: boolean }) {
    const pathname = usePathname() ?? '';
    // Portada y páginas por rubro comparten el estilo de la landing.
    const isLanding = pathname === '/' || pathname.startsWith('/para/');
    const showSiteChrome =
        shouldShowMarketplaceSiteChrome(pathname) && !isAgendaOperatorSitePath(pathname);

    return (
        <AgendaLaunchModeContext.Provider value={agendaLaunchMode}>
            <AuthProvider appId="simpleagenda">
                {showSiteChrome ? (
                    <div className={`flex min-h-dvh flex-col${isLanding ? ' agenda-landing' : ''}`}>
                        <a
                            href="#contenido-principal"
                            className="sr-only focus:not-sr-only focus:block focus:border-b focus:border-(--border) focus:bg-(--surface) focus:px-6 focus:py-3 focus:text-sm focus:font-semibold focus:text-(--fg)"
                        >
                            Saltar al contenido
                        </a>
                        <Header />
                        <main id="contenido-principal" tabIndex={-1} className="flex-1">{children}</main>
                        <Footer />
                    </div>
                ) : (
                    <>{children}</>
                )}
                <AuthModal
                    registerSubtitle="Crea tu cuenta gratis y después configuras tus servicios y horarios."
                    registerPhoneHint="Para avisos de tu agenda. Puedes agregarlo después."
                />
                <MarketingAnalytics />
            </AuthProvider>
        </AgendaLaunchModeContext.Provider>
    );
}

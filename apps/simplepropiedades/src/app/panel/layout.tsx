'use client';

import { AuthGuard } from '@/components/auth/auth-guard';
import { Header } from '@/components/layout/header';
import { MarketplacePanelShell, PanelConfirmProvider, PanelUsageTracker, PostRegistrationRoleWizardGate } from '@simple/ui/panel';
import { useAuth } from '@simple/auth';
import { usePathname } from 'next/navigation';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    const { user } = useAuth();
    const pathname = usePathname() ?? '';
    const isPublishFlow = pathname.startsWith('/panel/publicar');
    const isInvitationRoute = pathname === '/panel/equipo';

    return (
        <AuthGuard allowInvitationPreview={isInvitationRoute}>
            <PanelUsageTracker vertical="propiedades" />
            <PanelConfirmProvider>
                {isPublishFlow ? (
                    <PostRegistrationRoleWizardGate vertical="propiedades" enabled>
                        {children}
                    </PostRegistrationRoleWizardGate>
                ) : (
                    <PostRegistrationRoleWizardGate vertical="propiedades" enabled={!isInvitationRoute}>
                        <div className="flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
                            <div className="shrink-0">
                                <Header />
                            </div>
                            <MarketplacePanelShell vertical="propiedades" user={user}>
                                {children}
                            </MarketplacePanelShell>
                        </div>
                    </PostRegistrationRoleWizardGate>
                )}
            </PanelConfirmProvider>
        </AuthGuard>
    );
}

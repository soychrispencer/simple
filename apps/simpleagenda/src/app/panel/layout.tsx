'use client';

import { AuthGuard } from '@/components/auth/auth-guard';
import { SubscriptionGate } from '@/components/auth/subscription-gate';
import { Header } from '@/components/layout/header';
import { PanelShell } from '@/components/panel/panel-shell';
import { AgendaVocabProvider } from '@/components/panel/agenda-vocab-context';
import { PanelConfirmProvider, PanelInstallAppProvider, PanelUndoProvider, PanelUsageTracker, PostRegistrationRoleWizardGate } from '@simple/ui/panel';
import './panel-identity.css';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <AuthGuard>
            <PanelUsageTracker vertical="agenda" />
            <SubscriptionGate>
                <PanelConfirmProvider>
                <PanelUndoProvider>
                <PanelInstallAppProvider>
                    <AgendaVocabProvider>
                        <PostRegistrationRoleWizardGate vertical="agenda" enabled>
                            <div className="agenda-panel-workspace flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
                                <div className="agenda-panel-quick-action shrink-0">
                                    <Header variant="panel" />
                                </div>
                                <PanelShell>
                                    {children}
                                </PanelShell>
                            </div>
                        </PostRegistrationRoleWizardGate>
                    </AgendaVocabProvider>
                </PanelInstallAppProvider>
                </PanelUndoProvider>
                </PanelConfirmProvider>
            </SubscriptionGate>
        </AuthGuard>
    );
}

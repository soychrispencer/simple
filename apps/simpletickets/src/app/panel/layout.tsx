'use client';

import { PanelAuthGuard } from '@simple/auth';
import { PanelConfirmProvider, PanelInstallAppProvider, PanelUndoProvider, PanelUsageTracker } from '@simple/ui/panel';
import { Header } from '@/components/layout/header';
import { TicketsPanelShell } from '@/components/panel/tickets-panel-shell';
import './panel-identity.css';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleTickets" brandAppId="simpletickets">
            <PanelUsageTracker vertical="tickets" />
            <PanelConfirmProvider>
                <PanelUndoProvider>
                    <PanelInstallAppProvider>
                        <div className="tickets-panel-workspace flex min-h-screen min-w-0 flex-col bg-(--bg) text-(--fg)">
                            <div className="shrink-0">
                                <Header variant="panel" />
                            </div>
                            <TicketsPanelShell>{children}</TicketsPanelShell>
                        </div>
                    </PanelInstallAppProvider>
                </PanelUndoProvider>
            </PanelConfirmProvider>
        </PanelAuthGuard>
    );
}

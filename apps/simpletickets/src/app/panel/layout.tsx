'use client';

import { PanelAuthGuard } from '@simple/auth';
import { PanelConfirmProvider, PanelInstallAppProvider, PanelUndoProvider, PanelUsageTracker } from '@simple/ui/panel';
import { Header } from '@/components/layout/header';
import { TicketsPanelShell } from '@/components/panel/tickets-panel-shell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleTickets" brandAppId="simpletickets">
            <PanelUsageTracker vertical="tickets" />
            <PanelConfirmProvider>
                <PanelUndoProvider>
                    <PanelInstallAppProvider>
                        <div className="flex min-h-dvh min-w-0 flex-col bg-(--bg) text-(--fg)">
                            <div className="shrink-0 lg:hidden"><Header /></div>
                            <TicketsPanelShell>{children}</TicketsPanelShell>
                        </div>
                    </PanelInstallAppProvider>
                </PanelUndoProvider>
            </PanelConfirmProvider>
        </PanelAuthGuard>
    );
}

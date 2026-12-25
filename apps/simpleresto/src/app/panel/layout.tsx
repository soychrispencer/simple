'use client';

import { PanelAuthGuard } from '@simple/auth';
import { PanelConfirmProvider } from '@simple/ui/panel';
import { ApprovalProvider } from '@/components/approval-context';
import { RestoProvider } from '@/components/resto-context';
import { RestoPanelShell } from '@/components/resto-panel-shell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleResto" brandAppId="simpleresto">
            <RestoProvider>
                <PanelConfirmProvider>
                    <ApprovalProvider>
                        <RestoPanelShell>{children}</RestoPanelShell>
                    </ApprovalProvider>
                </PanelConfirmProvider>
            </RestoProvider>
        </PanelAuthGuard>
    );
}

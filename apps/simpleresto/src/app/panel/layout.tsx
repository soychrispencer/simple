'use client';

import { PanelAuthGuard } from '@simple/auth';
import { PanelConfirmProvider } from '@simple/ui/panel';
import { RestoProvider } from '@/components/resto-context';
import { RestoPanelShell } from '@/components/resto-panel-shell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
    return (
        <PanelAuthGuard appLabel="SimpleResto" brandAppId="simpleresto">
            <RestoProvider>
                <PanelConfirmProvider>
                    <RestoPanelShell>{children}</RestoPanelShell>
                </PanelConfirmProvider>
            </RestoProvider>
        </PanelAuthGuard>
    );
}
